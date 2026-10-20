import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import type { Session } from '../db/types'
import { Tablet } from './Tablet'

/** Nombre d'exercices et de séries d'une séance, et séries faites par exercice (pour la tablette). */
export function useSessionSummary(sessionId: string) {
  return useLiveQuery(async () => {
    const items = (await db.session_exercises.where('session_id').equals(sessionId).toArray())
      .filter((x) => !x.deleted)
      .sort((a, b) => a.position - b.position)
    const logs = (await db.set_logs.where('session_id').equals(sessionId).toArray()).filter((l) => !l.deleted)
    const groups = items.map((it) => ({ total: it.sets, done: logs.filter((l) => l.session_exercise_id === it.id).length }))
    return { count: items.length, sets: items.reduce((n, x) => n + x.sets, 0), groups }
  }, [sessionId])
}

export function summaryText(s: { count: number; sets: number } | undefined): string {
  if (!s) return ''
  if (!s.count) return 'Aucun exercice'
  return `${s.count} exercice${s.count > 1 ? 's' : ''}, ${s.sets} série${s.sets > 1 ? 's' : ''}`
}

export function StatusBadge({ status }: { status: Session['status'] }) {
  if (status === 'done') return <span className="chrome rounded-full px-2 py-0.5 text-[12px] font-semibold">Faite</span>
  if (status === 'skipped') return <span className="text-sm text-faint">Sautée</span>
  return null
}

/** Une séance dans une liste : titre, résumé et tablette, séparée des autres par un filet. */
export function SessionCard({ session, compact = false, flat = false }: { session: Session; compact?: boolean; flat?: boolean }) {
  const summary = useSessionSummary(session.id)
  return (
    <Link to={`/seance/${session.id}`} className={`block py-3 ${flat ? '' : 'hairline'} ${session.status === 'skipped' ? 'opacity-50' : ''}`}>
      <div className="flex items-baseline gap-3">
        <p className="min-w-0 flex-1 truncate font-semibold">{session.title}</p>
        <StatusBadge status={session.status} />
      </div>
      {!compact && summary && (
        <div className="mt-1.5 flex items-center gap-3">
          <Tablet groups={summary.groups} size={8} />
          <span className="text-sm text-soft">{summaryText(summary)}</span>
        </div>
      )}
    </Link>
  )
}
