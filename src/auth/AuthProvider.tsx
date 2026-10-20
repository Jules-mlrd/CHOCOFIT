import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ensureSeed } from '../data/seed'
import { db } from '../db/db'
import type { Profile } from '../db/types'
import { supabase } from '../lib/supabase'
import { startSync } from '../sync/runner'

export const LOCAL_ID = '00000000-0000-4000-8000-000000000001'
const ME_KEY = 'chocofit.me'
const ACTIVE_KEY = 'chocofit.activeOwner'

type Status = 'loading' | 'signed-out' | 'needs-join' | 'ready'

interface AuthContextValue {
  status: Status
  mode: 'local' | 'cloud'
  me: Profile | null
  isCoach: boolean
  /** Athlète dont on regarde/modifie les données (soi-même par défaut). */
  activeOwnerId: string
  activeOwner: Profile | null
  setActiveOwnerId: (id: string) => void
  /** Moi + mes athlètes si je suis coach. */
  people: Profile[]
  join: (name: string, code: string) => Promise<void>
  rename: (name: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* stockage indisponible : on continue sans cache */
  }
}

async function resetLocalData() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
  })
  await ensureSeed(db)
}

function localProfile(): Profile {
  const cached = readJSON<Profile>(ME_KEY)
  return {
    id: LOCAL_ID,
    display_name: cached?.id === LOCAL_ID ? cached.display_name : 'Moi',
    role: 'coach',
    coach_id: null,
    updated_at: new Date(0).toISOString(),
    deleted: false,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode = supabase ? 'cloud' : 'local'
  const [status, setStatus] = useState<Status>('loading')
  const [me, setMe] = useState<Profile | null>(null)
  const [activeOwnerId, setActive] = useState<string>(() => readJSON<string>(ACTIVE_KEY) ?? '')

  const becomeReady = useCallback(async (profile: Profile) => {
    await db.profiles.put(profile)
    writeJSON(ME_KEY, profile)
    setMe(profile)
    setStatus('ready')
  }, [])

  /** Après connexion : charge le profil (ou demande de rejoindre). */
  const resolveCloudUser = useCallback(
    async (userId: string) => {
      const cached = readJSON<Profile>(ME_KEY)
      if (cached && cached.id !== userId) {
        // Autre compte sur ce téléphone : on repart d'une base propre.
        await resetLocalData()
        writeJSON(ACTIVE_KEY, null)
        setActive('')
      }
      if (cached?.id === userId) {
        setMe(cached)
        setStatus('ready')
      }
      const { data, error } = await supabase!.from('profiles').select('*').eq('id', userId).maybeSingle()
      if (error) {
        if (!cached || cached.id !== userId) setStatus('needs-join')
        return
      }
      if (data) await becomeReady(data as Profile)
      else setStatus('needs-join')
    },
    [becomeReady],
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await ensureSeed(db)
      if (!supabase) {
        if (!cancelled) await becomeReady(localProfile())
        return
      }
      const { data } = await supabase.auth.getSession()
      if (cancelled) return
      if (data.session) await resolveCloudUser(data.session.user.id)
      else setStatus('signed-out')
    })()
    if (!supabase) return () => void (cancelled = true)
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setMe(null)
        setStatus('signed-out')
      } else if (event === 'SIGNED_IN' && session) {
        setTimeout(() => resolveCloudUser(session.user.id), 0)
      }
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [becomeReady, resolveCloudUser])

  useEffect(() => {
    if (mode === 'cloud' && status === 'ready') return startSync()
  }, [mode, status])

  const athletes = useLiveQuery(
    async () => (me?.role === 'coach' ? (await db.profiles.where('coach_id').equals(me.id).toArray()).filter((p) => !p.deleted) : []),
    [me?.id, me?.role],
    [] as Profile[],
  )

  const people = useMemo(() => (me ? [me, ...athletes.sort((a, b) => a.display_name.localeCompare(b.display_name))] : []), [me, athletes])
  const effectiveActive = people.some((p) => p.id === activeOwnerId) ? activeOwnerId : (me?.id ?? '')

  const value: AuthContextValue = {
    status,
    mode,
    me,
    isCoach: me?.role === 'coach',
    activeOwnerId: effectiveActive,
    activeOwner: people.find((p) => p.id === effectiveActive) ?? null,
    setActiveOwnerId: (id) => {
      writeJSON(ACTIVE_KEY, id)
      setActive(id)
    },
    people,
    join: async (name, code) => {
      if (!supabase) return
      const { data, error } = await supabase.rpc('join_app', { p_name: name, p_code: code || null })
      if (error) throw new Error(error.message)
      await becomeReady(data as Profile)
    },
    rename: async (name) => {
      if (!me) return
      const updated = { ...me, display_name: name, updated_at: new Date().toISOString() }
      if (supabase) {
        const { error } = await supabase
          .from('profiles')
          .update({ display_name: name, updated_at: updated.updated_at })
          .eq('id', me.id)
        if (error) throw new Error(error.message)
      }
      await becomeReady(updated)
    },
    signOut: async () => {
      if (!supabase) return
      await supabase.auth.signOut()
      await resetLocalData()
      writeJSON(ME_KEY, null)
      writeJSON(ACTIVE_KEY, null)
      setMe(null)
      setStatus('signed-out')
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth hors de AuthProvider')
  return ctx
}

/** Nom affiché d'un profil à partir de son id. */
export function usePersonName(id: string | null | undefined): string {
  const { people } = useAuth()
  return people.find((p) => p.id === id)?.display_name ?? ''
}
