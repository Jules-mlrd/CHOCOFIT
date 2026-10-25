import type React from 'react'
import { addDays, format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { PageHeader } from '../components/Layout'
import { LiquidBackdrop } from '../components/LiquidLazy'
import { SessionCard, summaryText, useSessionSummary } from '../components/SessionCard'
import { Tablet } from '../components/Tablet'
import { db } from '../db/db'
import { newId, putRow } from '../db/repo'
import type { Session } from '../db/types'
import { toDay, validateSession } from '../domain/planning'
import { Icon } from '../components/Icon'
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
  const name = isSelf ? (me?.display_name && me.display_name !== 'Moi' ? me.display_name : null) : (activeOwner?.display_name ?? null)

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

  const dateTitle = format(new Date(), 'EEEE d MMMM', { locale: fr })

  return (
    <>
      <PageHeader
        title={dateTitle.charAt(0).toUpperCase() + dateTitle.slice(1)}
        subtitle={isSelf ? (name ? `Salut ${name}` : undefined) : `Planning de ${name}`}
      />
      <div className="flex flex-col gap-9 px-4">
        <section>
          {todays === undefined ? null : todays.length === 0 ? (
            <LiquidCard>
              <p className="section">Pas de séance aujourd'hui</p>
              <p className="mt-1 text-soft">Jour de repos, ou une séance à improviser.</p>
              <button className="btn-primary mt-5 w-full" onClick={create}>
                Créer une séance pour aujourd'hui
              </button>
            </LiquidCard>
          ) : (
            <div className="flex flex-col gap-4">
              {todays.map((s) => (
                <TodayHero key={s.id} session={s} />
              ))}
            </div>
          )}
        </section>

        {missed.length > 0 && (
          <section>
            <h2 className="section">Pas encore faites</h2>
            <div className="panel mt-3">
              {missed.map((s) => (
                <DatedSession key={s.id} session={s} />
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="section">À venir</h2>
            <Link to="/planning" className="text-[15px] text-soft">
              Voir le planning
            </Link>
          </div>
          {upcoming?.length ? (
            <div className="panel mt-3">
              {upcoming.slice(0, 6).map((s) => (
                <DatedSession key={s.id} session={s} />
              ))}
            </div>
          ) : (
            <p className="mt-1 text-soft">Rien de prévu dans les deux prochaines semaines.</p>
          )}
        </section>
      </div>
    </>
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

function TodayHero({ session }: { session: Session }) {
  const summary = useSessionSummary(session.id)
  const navigate = useNavigate()
  const names = useLiveQuery(async () => {
    const items = (await db.session_exercises.where('session_id').equals(session.id).toArray())
      .filter((x) => !x.deleted)
      .sort((a, b) => a.position - b.position)
    const ex = await db.exercises.bulkGet(items.map((i) => i.exercise_id))
    return ex.map((e) => e?.name).filter(Boolean) as string[]
  }, [session.id])

  return (
    <LiquidCard>
      <div className="flex items-baseline gap-3">
        <h2 className="min-w-0 flex-1 font-display text-[28px] leading-tight font-semibold">{session.title}</h2>
        {session.status === 'done' && <span className="neon-green rounded-full px-2.5 py-0.5 text-[13px] font-semibold">Faite</span>}
      </div>
      {summary && (
        <>
          <p className="mt-0.5 text-soft">{summaryText(summary)}</p>
          <div className="mt-4">
            <Tablet groups={summary.groups} size={16} missed={session.status !== 'planned'} />
          </div>
        </>
      )}
      {names && names.length > 0 && (
        <ul className="mt-4 text-[15px] leading-7 text-white/75">
          {names.slice(0, 6).map((n, i) => (
            <li key={i}>{n}</li>
          ))}
          {names.length > 6 && <li>et {names.length - 6} autres</li>}
        </ul>
      )}
      <div className="mt-5 flex gap-2">
        <button className="btn-primary flex-1" onClick={() => navigate(`/seance/${session.id}/go`)}>
          {session.status === 'done' ? 'Revoir la séance' : session.started_at ? 'Reprendre' : 'Démarrer'}
        </button>
        <button className="btn-ghost" onClick={() => navigate(`/seance/${session.id}`)}>
          Modifier
        </button>
      </div>
      {session.status !== 'done' && (
        <button className="btn neon-green mt-2 w-full" disabled={!summary?.count} onClick={() => validateSession(session.id)}>
          <Icon name="check" className="size-5" strokeWidth={2.5} /> Valider la séance
        </button>
      )}
    </LiquidCard>
  )
}

/** Carte du jour : du chrome liquide qui ondule, vu à travers une plaque de verre. */
function LiquidCard({ children }: { children: React.ReactNode }) {
  return (
    <article className="relative isolate overflow-hidden rounded-[32px] border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
      <LiquidBackdrop className="absolute inset-0 -z-10 h-full w-full" speed={0.35} />
      <div className="absolute inset-0 -z-10 bg-black/45" aria-hidden="true" />
      <div className="glass m-2 rounded-[26px] p-5 !shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]">{children}</div>
    </article>
  )
}
