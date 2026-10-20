import { db, type ChocofitDB } from './db'
import type { PushTable, TableRows } from './types'

let lastStamp = 0

/**
 * Horodatage ISO strictement croissant sur cet appareil : deux modifs faites dans
 * la même milliseconde gardent un ordre clair pour la règle « la dernière gagne ».
 */
export function nowStamp(): string {
  const t = Math.max(Date.now(), lastStamp + 1)
  lastStamp = t
  return new Date(t).toISOString()
}

export function newId(): string {
  return crypto.randomUUID()
}

type Listener = () => void
const listeners = new Set<Listener>()

/** Appelé après chaque modification locale (sert à déclencher la synchro). */
export function onLocalChange(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function notify() {
  for (const fn of listeners) fn()
}

type Row<T extends PushTable> = TableRows[T]
type NewRow<T extends PushTable> = Omit<Row<T>, 'updated_at' | 'deleted' | 'synced_at'> &
  Partial<Pick<Row<T>, 'deleted'>>

/** Crée ou remplace des lignes en local et les met dans la file d'envoi. */
export async function putRows<T extends PushTable>(
  table: T,
  rows: NewRow<T>[],
  database: ChocofitDB = db,
): Promise<Row<T>[]> {
  const out = rows.map((r) => ({ deleted: false, ...r, updated_at: nowStamp() }) as Row<T>)
  await database.transaction('rw', database.table(table), database.outbox, async () => {
    await database.table(table).bulkPut(out)
    await database.outbox.bulkPut(
      out.map((r) => ({ key: `${table}:${r.id}`, table, id: r.id, updated_at: r.updated_at })),
    )
  })
  notify()
  return out
}

export async function putRow<T extends PushTable>(
  table: T,
  row: NewRow<T>,
  database: ChocofitDB = db,
): Promise<Row<T>> {
  return (await putRows(table, [row], database))[0]
}

/** Modifie certains champs d'une ligne existante. */
export async function patchRow<T extends PushTable>(
  table: T,
  id: string,
  changes: Partial<Omit<Row<T>, 'id' | 'updated_at' | 'synced_at'>>,
  database: ChocofitDB = db,
): Promise<void> {
  await database.transaction('rw', database.table(table), database.outbox, async () => {
    const current = (await database.table(table).get(id)) as Row<T> | undefined
    if (!current) throw new Error(`${table} ${id} introuvable`)
    const updated_at = nowStamp()
    await database.table(table).put({ ...current, ...changes, updated_at })
    await database.outbox.put({ key: `${table}:${id}`, table, id, updated_at })
  })
  notify()
}

/** Suppression douce (propagée aux autres appareils). */
export function removeRow(table: PushTable, id: string, database: ChocofitDB = db) {
  return patchRow(table, id, { deleted: true } as never, database)
}

export async function removeRows(table: PushTable, ids: string[], database: ChocofitDB = db) {
  for (const id of ids) await removeRow(table, id, database)
}
