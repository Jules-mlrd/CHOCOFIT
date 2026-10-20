import { useSyncExternalStore } from 'react'
import { db } from '../db/db'
import { onLocalChange } from '../db/repo'
import { supabase } from '../lib/supabase'
import { pendingCount, syncOnce } from './sync'
import { supabaseRemote } from './supabaseRemote'

export type SyncState = 'local' | 'offline' | 'syncing' | 'idle' | 'error'

export interface SyncStatus {
  state: SyncState
  pending: number
  lastSyncAt: string | null
  error: string | null
}

let status: SyncStatus = {
  state: supabase ? 'idle' : 'local',
  pending: 0,
  lastSyncAt: null,
  error: null,
}
const subs = new Set<() => void>()

function set(p: Partial<SyncStatus>) {
  status = { ...status, ...p }
  for (const fn of subs) fn()
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn)
      return () => subs.delete(fn)
    },
    () => status,
  )
}

let running: Promise<void> | null = null
let again = false
let enabled = false

/** Lance une synchro (ou en programme une autre si une est déjà en cours). */
export function syncNow(): Promise<void> {
  if (!supabase || !enabled) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      if (!navigator.onLine) {
        set({ state: 'offline', pending: await pendingCount(db) })
        break
      }
      set({ state: 'syncing' })
      try {
        await syncOnce(db, supabaseRemote(supabase))
        set({ state: 'idle', error: null, lastSyncAt: new Date().toISOString(), pending: await pendingCount(db) })
      } catch (e) {
        const offline = !navigator.onLine
        set({
          state: offline ? 'offline' : 'error',
          error: offline ? null : e instanceof Error ? e.message : String(e),
          pending: await pendingCount(db),
        })
      }
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined

/** Démarre la synchro automatique (au démarrage, au retour du réseau, après chaque modif, chaque minute). */
export function startSync(): () => void {
  enabled = true
  const debounced = () => {
    pendingCount(db).then((pending) => set({ pending }))
    clearTimeout(timer)
    timer = setTimeout(syncNow, 1500)
  }
  const onVisible = () => document.visibilityState === 'visible' && syncNow()
  const onOffline = () => set({ state: 'offline' })
  const off = onLocalChange(debounced)
  window.addEventListener('online', syncNow)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  const interval = setInterval(syncNow, 60_000)
  syncNow()
  return () => {
    enabled = false
    off()
    window.removeEventListener('online', syncNow)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(interval)
    clearTimeout(timer)
  }
}
