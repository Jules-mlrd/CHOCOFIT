import type { RemoteStore } from '../sync/sync'

type AnyRow = { id: string; updated_at: string; synced_at?: string } & Record<string, unknown>

/** Imitation du serveur : même règle que le déclencheur SQL (la plus récente gagne, synced_at posé par le serveur). */
export function fakeRemote() {
  const tables = new Map<string, Map<string, AnyRow>>()
  let clock = Date.parse('2026-01-01T00:00:00Z')
  const t = (name: string) => {
    if (!tables.has(name)) tables.set(name, new Map())
    return tables.get(name)!
  }
  const remote: RemoteStore & { tables: typeof tables; calls: number } = {
    tables,
    calls: 0,
    async upsert(table, rows) {
      remote.calls++
      for (const r of rows) {
        const cur = t(table).get(r.id)
        if (cur && r.updated_at < cur.updated_at) continue
        t(table).set(r.id, { ...r, synced_at: new Date(++clock).toISOString() })
      }
    },
    async pullSince(table, since, from, to) {
      return [...t(table).values()]
        .filter((r) => r.synced_at! > since)
        .sort((a, b) => a.synced_at!.localeCompare(b.synced_at!) || a.id.localeCompare(b.id))
        .slice(from, to + 1)
        .map((r) => structuredClone(r))
    },
  }
  return remote
}
