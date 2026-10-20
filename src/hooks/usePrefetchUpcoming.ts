import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../db/db'
import { toDay } from '../domain/planning'
import { exerciseMedia, prefetchClips } from '../lib/prefetch'

/** Met en cache les clips et photos des séances des 3 prochaines semaines (pour la salle sans réseau). */
export function usePrefetchUpcomingClips(ownerId: string) {
  const urls = useLiveQuery(async () => {
    if (!ownerId) return []
    const from = toDay(addDays(new Date(), -1))
    const to = toDay(addDays(new Date(), 21))
    const sessions = (
      await db.sessions.where('[owner_id+scheduled_date]').between([ownerId, from], [ownerId, to], true, true).toArray()
    ).filter((s) => !s.deleted && s.status === 'planned')
    const items = await db.session_exercises.where('session_id').anyOf(sessions.map((s) => s.id)).toArray()
    const exercises = await db.exercises.bulkGet([...new Set(items.filter((i) => !i.deleted).map((i) => i.exercise_id))])
    return exercises.flatMap((e) => (e ? exerciseMedia(e) : [])).sort()
  }, [ownerId])
  const key = urls?.join('|') ?? ''

  useEffect(() => {
    if (!key) return
    const run = () => void prefetchClips(key.split('|'))
    const t = setTimeout(run, 3000)
    window.addEventListener('online', run)
    return () => {
      clearTimeout(t)
      window.removeEventListener('online', run)
    }
  }, [key])
}
