import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import type { Session } from '../db/types'
import { Icon } from './Icon'

export function useSessionSummary(sessionId: string) {
  return useLiveQuery(async () => {
    const items = (await db.session_exercises.where('session_id').equals(sessionId).toArray()).filter((x) => !x.deleted)
    return { count: items.length, sets: items.reduce((n, x) => n + x.sets, 0) }
  }, [sessionId])
}

export function StatusBadge({ status }: { status: Session['status'] }) {
  if (status === 'done') return <span className="chip bg-mint/15 text-mint"><Icon name="check" className="mr-1 size-3" />Faite</span>
  if (status === 'skipped') return <span className="chip">Sautée</span>
  return null
}

export function SessionCard({ session, compact = false }: { session: Session; compact?: boolean }) {
  const summary = useSessionSummary(session.id)
  return (
    <Link
      to={`/seance/${session.id}`}
      className={`flex items-center gap-3 rounded-xl border-l-4 bg-cocoa-800 px-3 py-2.5 ${
        session.status === 'done' ? 'border-mint' : session.status === 'skipped' ? 'border-cocoa-500 opacity-60' : 'border-caramel'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{session.title}</p>
        {!compact && summary && (
          <p className="text-xs text-muted">
            {summary.count} exercice{summary.count > 1 ? 's' : ''} · {summary.sets} séries
          </p>
        )}
      </div>
      <StatusBadge status={session.status} />
    </Link>
  )
}
