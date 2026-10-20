import type { ChocofitDB } from '../db/db'
import { getMeta, setMeta } from '../db/db'
import type { Exercise } from '../db/types'
import seed from './exercises.seed.json'

export const SEED_VERSION = 3

/**
 * Ajoute la bibliothèque d'exercices de départ en local. Une version déjà modifiée
 * (en local ou reçue du serveur) n'est jamais écrasée.
 */
export async function ensureSeed(database: ChocofitDB): Promise<void> {
  const done = await getMeta<number>('seed_version', database)
  if (done && done >= SEED_VERSION) return
  const rows = seed as Exercise[]
  await database.transaction('rw', database.exercises, async () => {
    const existing = await database.exercises.bulkGet(rows.map((r) => r.id))
    const fresh = rows.filter((r, i) => {
      const cur = existing[i]
      return !cur || cur.updated_at <= r.updated_at
    })
    await database.exercises.bulkPut(fresh)
  })
  await setMeta('seed_version', SEED_VERSION, database)
}
