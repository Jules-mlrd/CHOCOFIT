import type { ChocofitDB } from '../db/db'
import { getMeta, setMeta } from '../db/db'
import { PULL_TABLES, PUSH_TABLES, type PushTable, type TableName } from '../db/types'

type AnyRow = { id: string; updated_at: string; synced_at?: string } & Record<string, unknown>

/** Ce dont la synchro a besoin côté serveur (Supabase en vrai, une imitation en test). */
export interface RemoteStore {
  upsert(table: PushTable, rows: AnyRow[]): Promise<void>
  /** Lignes dont synced_at > since, triées par synced_at, de l'index `from` à `to` inclus. */
  pullSince(table: TableName, since: string, from: number, to: number): Promise<AnyRow[]>
}

const PAGE = 500
const BATCH = 200
/** Marge de sécurité : on relit les 2 dernières minutes à chaque passage (les écritures sont idempotentes). */
const OVERLAP_MS = 2 * 60 * 1000
const EPOCH = '1970-01-01T00:00:00.000Z'

export interface SyncResult {
  pushed: number
  pulled: number
}

/** Envoie les modifications locales en attente. */
export async function push(db: ChocofitDB, remote: RemoteStore): Promise<number> {
  let pushed = 0
  for (const table of PUSH_TABLES) {
    const entries = await db.outbox.where('table').equals(table).toArray()
    for (let i = 0; i < entries.length; i += BATCH) {
      const chunk = entries.slice(i, i + BATCH)
      const rows = (await db.table(table).bulkGet(chunk.map((e) => e.id))).filter(Boolean) as AnyRow[]
      if (rows.length) {
        await remote.upsert(
          table,
          rows.map(({ synced_at: _ignored, ...r }) => r as AnyRow),
        )
      }
      // On ne retire de la file que ce qui n'a pas été re-modifié pendant l'envoi.
      await db.transaction('rw', db.outbox, async () => {
        for (const e of chunk) {
          const current = await db.outbox.get(e.key)
          if (current && current.updated_at === e.updated_at) await db.outbox.delete(e.key)
        }
      })
      pushed += rows.length
    }
  }
  return pushed
}

/** Récupère les modifications faites ailleurs (autres appareils, coach…). */
export async function pull(db: ChocofitDB, remote: RemoteStore): Promise<number> {
  let pulled = 0
  for (const table of PULL_TABLES) {
    const cursorKey = `cursor:${table}`
    const cursor = (await getMeta<string>(cursorKey, db)) ?? EPOCH
    const since = new Date(Math.max(0, Date.parse(cursor) - OVERLAP_MS)).toISOString()
    let maxSeen = cursor
    for (let from = 0; ; from += PAGE) {
      const rows = await remote.pullSince(table, since, from, from + PAGE - 1)
      if (rows.length) {
        await applyRemote(db, table, rows)
        pulled += rows.length
        for (const r of rows) if (r.synced_at && r.synced_at > maxSeen) maxSeen = r.synced_at
      }
      if (rows.length < PAGE) break
    }
    await setMeta(cursorKey, maxSeen, db)
  }
  return pulled
}

/** Fusionne des lignes venues du serveur : la plus récente (updated_at) gagne. */
export async function applyRemote(db: ChocofitDB, table: TableName, rows: AnyRow[]): Promise<void> {
  await db.transaction('rw', db.table(table), db.outbox, async () => {
    for (const raw of rows) {
      const remoteRow = normalize(raw)
      const key = `${table}:${remoteRow.id}`
      const local = (await db.table(table).get(remoteRow.id)) as AnyRow | undefined
      const pending = await db.outbox.get(key)
      if (pending && local && local.updated_at > remoteRow.updated_at) continue
      await db.table(table).put(remoteRow)
      if (pending) await db.outbox.delete(key)
    }
  })
}

/** Postgres peut renvoyer des numeric en texte : on les remet en nombres. */
function normalize(row: AnyRow): AnyRow {
  const out: AnyRow = { ...row }
  for (const k of ['target_load_kg', 'load_kg', 'rpe']) {
    if (typeof out[k] === 'string') out[k] = Number(out[k])
  }
  if (typeof out.updated_at === 'string') out.updated_at = new Date(out.updated_at).toISOString()
  return out
}

export async function syncOnce(db: ChocofitDB, remote: RemoteStore): Promise<SyncResult> {
  const pushed = await push(db, remote)
  const pulled = await pull(db, remote)
  return { pushed, pulled }
}

export async function pendingCount(db: ChocofitDB): Promise<number> {
  return db.outbox.count()
}
