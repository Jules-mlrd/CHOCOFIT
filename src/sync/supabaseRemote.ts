import type { SupabaseClient } from '@supabase/supabase-js'
import type { RemoteStore } from './sync'

export function supabaseRemote(client: SupabaseClient): RemoteStore {
  return {
    async upsert(table, rows) {
      const { error } = await client.from(table).upsert(rows, { onConflict: 'id' })
      if (error) throw new Error(`Envoi ${table} : ${error.message}`)
    },
    async pullSince(table, since, from, to) {
      const { data, error } = await client
        .from(table)
        .select('*')
        .gt('synced_at', since)
        .order('synced_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
      if (error) throw new Error(`Réception ${table} : ${error.message}`)
      return data ?? []
    },
  }
}
