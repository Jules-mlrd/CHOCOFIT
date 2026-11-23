import { useLiveQuery } from 'dexie-react-hooks'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import type { Session } from '../db/types'
import { toDay } from '../domain/planning'
import { Tablet } from './Tablet'

/** État d'une séance pour les couleurs : faite (vert), manquée ou sautée (rouge), à venir (blanc). */
export function sessionState(s: Session): 'done' | 'missed' | 'pending' {
  if (s.status === 'done') return 'done'
  if (s.status === 'skipped') return 'missed'
  return s.scheduled_date && s.scheduled_date < toDay(new Date()) ? 'missed' : 'pending'
}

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

export function StatusBadge({ session }: { session: Session }) {
  const state = sessionState(session)
  if (state === 'done') return <span className="neon-green rounded-full px-2 py-0.5 text-[12px] font-semibold">Faite</span>
  if (state === 'missed')
    return <span className="neon-red rounded-full px-2 py-0.5 text-[12px] font-semibold">{session.status === 'skipped' ? 'Sautée' : 'Pas faite'}</span>
  return null
}

/** Une séance dans une liste : titre, résumé et tablette, séparée des autres par un filet. */
export function SessionCard({ session, compact = false, flat = false }: { session: Session; compact?: boolean; flat?: boolean }) {
  const summary = useSessionSummary(session.id)
  return (
    <Link to={`/seance/${session.id}`} className={`block py-3 ${flat ? '' : 'hairline'} ${session.status === 'skipped' ? 'opacity-50' : ''}`}>
      <div className="flex items-baseline gap-3">
        <p className="min-w-0 flex-1 truncate font-semibold">{session.title}</p>
        <StatusBadge session={session} />
      </div>
      {!compact && summary && (
        <>
          <p className="mt-0.5 text-sm text-soft">{summaryText(summary)}</p>
          {summary.sets > 0 && (
            <div className="mt-1.5">
              <Tablet groups={summary.groups} size={7} missed={sessionState(session) !== 'pending'} />
            </div>
          )}
        </>
      )}
    </Link>
  )
}

/** Séance d'une liste, avec sa date dans une colonne à gauche. */
export function DatedSession({ session }: { session: Session }) {
  const d = parseISO(session.scheduled_date!)
  return (
    <div className="grid grid-cols-[3.25rem_1fr] items-start hairline">
      <div className="pt-3 leading-tight">
        <p className="text-[13px] text-soft">{format(d, 'EEE', { locale: fr })}</p>
        <p className="chrome-text font-display text-[22px] font-semibold">{format(d, 'd')}</p>
      </div>
      <SessionCard session={session} flat />
    </div>
  )
}

