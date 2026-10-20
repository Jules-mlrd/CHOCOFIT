import { addDays, format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Icon } from '../components/Icon'
import { Empty, PageHeader } from '../components/Layout'
import { SessionCard, useSessionSummary } from '../components/SessionCard'
import { newId, putRow } from '../db/repo'
import type { Session } from '../db/types'
import { toDay } from '../domain/planning'
import { useSessionsBetween } from '../hooks/data'

export function Today() {
  const { activeOwnerId, activeOwner, me } = useAuth()
  const navigate = useNavigate()
  const today = toDay(new Date())
  const todays = useSessionsBetween(activeOwnerId, today, today)
  const upcoming = useSessionsBetween(activeOwnerId, toDay(addDays(new Date(), 1)), toDay(addDays(new Date(), 14)))
  const past = useSessionsBetween(activeOwnerId, toDay(addDays(new Date(), -7)), toDay(addDays(new Date(), -1)))
  const missed = past?.filter((s) => s.status === 'planned') ?? []
  const isSelf = activeOwnerId === me?.id

  async function create() {
    const s = await putRow('sessions', {
      id: newId(),
      owner_id: activeOwnerId,
      program_id: null,
      title: 'Nouvelle séance',
      scheduled_date: today,
      position: todays?.length ?? 0,
      status: 'planned',
      notes: null,
      started_at: null,
      completed_at: null,
    })
    navigate(`/seance/${s.id}`)
  }

  return (
    <>
      <PageHeader title={isSelf ? (me?.display_name && me.display_name !== 'Moi' ? `Salut ${me.display_name}` : 'Salut 👋') : (activeOwner?.display_name ?? '')} />
      <div className="flex flex-col gap-6 px-4">
        <section>
          <p className="mb-2 text-sm font-medium capitalize text-muted">{format(new Date(), 'EEEE d MMMM', { locale: fr })}</p>
          {todays === undefined ? null : todays.length === 0 ? (
            <div className="card">
              <Empty icon="calendar" title="Repos aujourd'hui">
                Aucune séance prévue.
              </Empty>
              <button className="btn-ghost w-full" onClick={create}>
                <Icon name="plus" /> Créer une séance pour aujourd'hui
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {todays.map((s) => (
                <TodayHero key={s.id} session={s} />
              ))}
            </div>
          )}
        </section>

        {missed.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-berry">En retard</h2>
            <div className="flex flex-col gap-2">
              {missed.map((s) => (
                <div key={s.id}>
                  <p className="mb-1 text-xs capitalize text-muted">{format(new Date(s.scheduled_date!), 'EEEE d MMM', { locale: fr })}</p>
                  <SessionCard session={s} />
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">À venir</h2>
            <Link to="/planning" className="text-sm font-semibold text-caramel">Planning</Link>
          </div>
          {upcoming?.length ? (
            <div className="flex flex-col gap-2">
              {upcoming.slice(0, 6).map((s) => (
                <div key={s.id}>
                  <p className="mb-1 text-xs capitalize text-muted">{format(new Date(s.scheduled_date!), 'EEEE d MMM', { locale: fr })}</p>
                  <SessionCard session={s} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Rien de prévu dans les 2 prochaines semaines.</p>
          )}
        </section>
      </div>
    </>
  )
}

function TodayHero({ session }: { session: Session }) {
  const summary = useSessionSummary(session.id)
  const navigate = useNavigate()
  return (
    <div className="card bg-gradient-to-br from-cocoa-700 to-cocoa-800">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xl font-bold">{session.title}</p>
          {summary && (
            <p className="text-sm text-muted">
              {summary.count} exercices · {summary.sets} séries
            </p>
          )}
        </div>
        {session.status === 'done' && <span className="chip bg-mint/15 text-mint">Faite ✓</span>}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button className="btn-ghost" onClick={() => navigate(`/seance/${session.id}`)}>
          Détails
        </button>
        <button className="btn-primary" onClick={() => navigate(`/seance/${session.id}/go`)}>
          <Icon name="play" className="size-4" /> {session.status === 'done' ? 'Revoir' : session.started_at ? 'Reprendre' : 'Démarrer'}
        </button>
      </div>
    </div>
  )
}
