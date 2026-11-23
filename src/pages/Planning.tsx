import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { addDays, addMonths, addWeeks, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Icon } from '../components/Icon'
import { PageHeader } from '../components/Layout'
import { sessionState, StatusBadge, summaryText, useSessionSummary } from '../components/SessionCard'
import { Sheet } from '../components/Sheet'
import { Tablet } from '../components/Tablet'
import { newId, nowStamp, patchRow, putRow } from '../db/repo'
import type { Session } from '../db/types'
import { copySession, deleteSession, moveSession, toDay, validateSession } from '../domain/planning'
import { useSessionsBetween, useUnscheduledSessions } from '../hooks/data'

const UNSCHEDULED = 'non-planifiees'

type Moving = { session: Session; copy: boolean }

export function Planning() {
  const { activeOwnerId } = useAuth()
  const [params, setParams] = useSearchParams()
  const view = params.get('vue') === 'mois' ? 'month' : 'week'
  const anchor = params.get('d') ? parseISO(params.get('d')!) : new Date()
  const today = toDay(new Date())

  const range =
    view === 'week'
      ? { from: startOfWeek(anchor, { weekStartsOn: 1 }), to: endOfWeek(anchor, { weekStartsOn: 1 }) }
      : {
          from: startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }),
          to: endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 }),
        }
  const sessions = useSessionsBetween(activeOwnerId, toDay(range.from), toDay(range.to)) ?? []
  const unscheduled = useUnscheduledSessions(activeOwnerId) ?? []
  const byDay = new Map<string, Session[]>()
  for (const s of sessions) byDay.set(s.scheduled_date!, [...(byDay.get(s.scheduled_date!) ?? []), s])

  const go = (d: Date, v = view) => setParams({ d: toDay(d), ...(v === 'month' ? { vue: 'mois' } : {}) }, { replace: true })
  const step = (dir: number) => go(view === 'week' ? addWeeks(anchor, dir) : addMonths(anchor, dir))

  // Glisser-déposer : appui long (250 ms) sur le téléphone pour ne pas gêner le défilement.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )
  const [dragging, setDragging] = useState<Session | null>(null)
  const lastDragEnd = useRef(0)
  const all = [...sessions, ...unscheduled]

  // Toucher une séance ouvre ses actions ; « Déplacer » attend ensuite le toucher d'un jour.
  const [selected, setSelected] = useState<Session | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  // Vue mois : jour dont on montre les séances dans une feuille.
  const [daySheet, setDaySheet] = useState<string | null>(null)
  const navigate = useNavigate()

  function onDragStart(e: DragStartEvent) {
    setDragging(all.find((s) => s.id === e.active.id) ?? null)
    navigator.vibrate?.(10)
  }
  async function onDragEnd(e: DragEndEvent) {
    setDragging(null)
    lastDragEnd.current = Date.now()
    if (!e.over) return
    const target = e.over.id === UNSCHEDULED ? null : String(e.over.id)
    await moveSession(String(e.active.id), target)
  }

  async function dropOn(day: string | null) {
    if (!moving) return
    if (moving.copy) await copySession(moving.session.id, { day })
    else await moveSession(moving.session.id, day)
    setMoving(null)
    navigator.vibrate?.(10)
  }

  const openSession = (s: Session) => {
    if (Date.now() - lastDragEnd.current < 300) return
    // En mode « Déplacer », toucher une séance revient à toucher son jour.
    if (moving) return void dropOn(s.scheduled_date)
    navigate(`/seance/${s.id}`)
  }
  const moreFor = (s: Session) => {
    if (!moving) setSelected(s)
  }

  const days: Date[] = []
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) days.push(d)

  const title =
    view === 'week'
      ? `${format(range.from, 'd MMM', { locale: fr })} – ${format(range.to, 'd MMM', { locale: fr })}`
      : format(anchor, 'MMMM yyyy', { locale: fr })


  return (
    <>
      <PageHeader title="Planning" />
      <div className="px-4">
        <div className="flex items-center gap-1">
          <button className="glass flex size-10 items-center justify-center rounded-full" onClick={() => step(-1)} aria-label="Précédent">
            <Icon name="left" strokeWidth={1.75} />
          </button>
          <p className="flex-1 text-center font-display text-xl font-semibold first-letter:uppercase">{title}</p>
          <button className="glass flex size-10 items-center justify-center rounded-full" onClick={() => step(1)} aria-label="Suivant">
            <Icon name="right" strokeWidth={1.75} />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="glass flex rounded-full p-1">
            {(['week', 'month'] as const).map((v) => (
              <button
                key={v}
                onClick={() => go(anchor, v)}
                aria-pressed={view === v}
                className={`rounded-full px-4 py-1.5 text-[15px] transition ${view === v ? 'chrome font-semibold' : 'text-soft'}`}
              >
                {v === 'week' ? 'Semaine' : 'Mois'}
              </button>
            ))}
          </div>
          <button className="ml-auto text-[15px] text-soft" onClick={() => go(new Date())}>
            Aujourd'hui
          </button>
        </div>
        <p className="mt-3 mb-2 text-sm text-faint">Touche une séance pour l'ouvrir, ⋯ pour la déplacer ou la dupliquer. Appui long pour la glisser sur un autre jour.</p>

        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          {view === 'week' ? (
            <div className="panel">
              {days.map((d) => {
                const day = toDay(d)
                const list = byDay.get(day) ?? []
                return (
                  <DayDrop
                    key={day}
                    id={day}
                    target={!!moving}
                    onPick={() => dropOn(day)}
                    className="grid grid-cols-[3.25rem_1fr] hairline py-2"
                  >
                    <DayLabel day={day} isToday={day === today} />
                    <div className="flex min-h-12 items-start gap-2">
                      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 self-stretch">
                        {list.map((s) => (
                          <DraggableSession key={s.id} session={s} onOpen={openSession} onMore={moreFor} faded={moving?.session.id === s.id} />
                        ))}
                        {!list.length && !moving && <AddSession day={day} ownerId={activeOwnerId} count={0} empty />}
                        {!list.length && moving && <span className="py-1 text-[15px] text-faint">Toucher pour placer ici</span>}
                      </div>
                      {list.length > 0 && !moving && <AddSession day={day} ownerId={activeOwnerId} count={list.length} empty={false} />}
                    </div>
                  </DayDrop>
                )
              })}
            </div>
          ) : (
            <>
              <div className="panel py-3">
                <div className="mb-1 grid grid-cols-7 text-center text-[13px] text-faint">
                  {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((l) => (
                    <span key={l}>{l}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {days.map((d) => {
                    const day = toDay(d)
                    const list = byDay.get(day) ?? []
                    return (
                      <DayDrop
                        key={day}
                        id={day}
                        target={!!moving}
                        onPick={() => (moving ? dropOn(day) : setDaySheet(day))}
                        className={`flex min-h-16 cursor-pointer flex-col items-center rounded-xl pt-1.5 pb-2 active:bg-white/10 ${isSameMonth(d, anchor) ? '' : 'opacity-35'}`}
                      >
                        <span
                          className={`flex size-7 items-center justify-center rounded-full font-display text-[17px] font-medium ${day === today ? 'chrome' : ''}`}
                          aria-label={`Le ${day}`}
                        >
                          {format(d, 'd')}
                        </span>
                        <div className="mt-1 flex flex-wrap justify-center">
                          {list.map((s) => (
                            <DraggableSession key={s.id} session={s} onOpen={() => (moving ? dropOn(day) : setDaySheet(day))} mini />
                          ))}
                        </div>
                      </DayDrop>
                    )
                  })}
                </div>
                <div className="mt-3 flex gap-4 text-sm text-soft">
                  <span className="flex items-center gap-1.5"><span className="neon-white size-3 rounded-[3px]" /> Prévue</span>
                  <span className="flex items-center gap-1.5"><span className="neon-green size-3 rounded-[3px]" /> Faite</span>
                  <span className="flex items-center gap-1.5"><span className="neon-red size-3 rounded-[3px]" /> Pas faite</span>
                </div>
              </div>
            </>
          )}

          <DayDrop
            id={UNSCHEDULED}
            target={!!moving}
            onPick={() => dropOn(null)}
            className="mt-6 rounded-[26px] border border-dashed border-white/20 bg-white/[0.03] px-4 py-4"
          >
            <p className="font-semibold">Non planifiées</p>
            <p className="text-sm text-soft">Dépose une séance ici pour la retirer du calendrier.</p>
            <div className="mt-1 flex flex-col gap-1.5">
              {unscheduled.map((s) => (
                <DraggableSession key={s.id} session={s} onOpen={openSession} onMore={moreFor} faded={moving?.session.id === s.id} />
              ))}
            </div>
          </DayDrop>

          <DragOverlay dropAnimation={null}>
            {dragging ? <SessionChip session={dragging} lifted /> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {moving && (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-40 px-4" role="status">
          <div className="glass-strong mx-auto flex max-w-md items-center gap-3 rounded-[22px] px-4 py-3">
            <Icon name={moving.copy ? 'copy' : 'move'} className="size-5 shrink-0" strokeWidth={1.75} />
            <p className="min-w-0 flex-1 text-[15px]">
              Touche le jour où {moving.copy ? 'copier' : 'mettre'} <span className="font-semibold">« {moving.session.title} »</span>
            </p>
            <button className="btn-quiet min-h-9 px-2 text-ink" onClick={() => setMoving(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {daySheet && (
        <Sheet open onClose={() => setDaySheet(null)} title={format(parseISO(daySheet), 'EEEE d MMMM', { locale: fr }).replace(/^./, (c) => c.toUpperCase())}>
          <div className="flex flex-col gap-2">
            {(byDay.get(daySheet) ?? []).map((s) => (
              <div key={s.id} role="button" data-session={s.id} onClick={() => navigate(`/seance/${s.id}`)} className="cursor-pointer">
                <SessionChip
                  session={s}
                  onMore={() => {
                    setDaySheet(null)
                    setSelected(s)
                  }}
                />
              </div>
            ))}
            {!(byDay.get(daySheet) ?? []).length && <p className="text-soft">Rien de prévu ce jour-là.</p>}
            <div className="mt-2">
              <AddSession day={daySheet} ownerId={activeOwnerId} count={(byDay.get(daySheet) ?? []).length} empty />
            </div>
          </div>
        </Sheet>
      )}

      <SessionActions
        session={selected}
        onClose={() => setSelected(null)}
        onMove={(s, copy) => {
          setSelected(null)
          setMoving({ session: s, copy })
        }}
      />
    </>
  )
}

/** Feuille d'actions d'une séance du planning. */
function SessionActions({
  session,
  onClose,
  onMove,
}: {
  session: Session | null
  onClose: () => void
  onMove: (s: Session, copy: boolean) => void
}) {
  const navigate = useNavigate()
  const summary = useSessionSummary(session?.id ?? '')
  if (!session) return null
  const status = (st: Session['status']) =>
    patchRow('sessions', session.id, st === 'done' ? { status: st, completed_at: session.completed_at ?? nowStamp() } : { status: st, completed_at: null }).then(onClose)
  return (
    <Sheet open onClose={onClose} title={session.title}>
      <p className="-mt-1 text-soft first-letter:uppercase">
        {session.scheduled_date ? format(parseISO(session.scheduled_date), 'EEEE d MMMM', { locale: fr }) : 'Non planifiée'}
        {summary ? `, ${summaryText(summary).toLowerCase()}` : ''}
      </p>
      {summary && summary.sets > 0 && (
        <div className="mt-3">
          <Tablet groups={summary.groups} size={10} missed={sessionState(session) !== 'pending'} />
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button className="btn-primary col-span-2" onClick={() => navigate(`/seance/${session.id}`)}>
          Ouvrir : charges et exercices
        </button>
        <button className="btn-ghost" onClick={() => navigate(`/seance/${session.id}/go`)} disabled={!summary?.count}>
          <Icon name="play" className="size-4" /> {session.status === 'done' ? 'Revoir' : session.started_at ? 'Reprendre' : 'Démarrer'}
        </button>
        <button className="btn-ghost" onClick={() => onMove(session, false)}>
          <Icon name="move" className="size-4" strokeWidth={1.75} /> Déplacer
        </button>
        <button className="btn-ghost" onClick={() => onMove(session, true)}>
          <Icon name="copy" className="size-4" strokeWidth={1.75} /> Dupliquer
        </button>
        {session.status === 'planned' ? (
          <button className="btn neon-green" onClick={async () => (await validateSession(session.id)) && onClose()}>
            <Icon name="check" className="size-4" strokeWidth={2.5} /> Valider
          </button>
        ) : (
          <button className="btn-ghost" onClick={() => status('planned')}>
            <Icon name="refresh" className="size-4" strokeWidth={1.75} /> Prévue
          </button>
        )}
        {session.status === 'planned' && (
          <button className="btn-ghost" onClick={() => status('skipped')}>
            <Icon name="skip" className="size-4" strokeWidth={1.75} /> Sautée
          </button>
        )}
        <button
          className="btn-ghost text-raspberry"
          onClick={async () => {
            if (!confirm(`Supprimer « ${session.title} » ?`)) return
            await deleteSession(session.id)
            onClose()
          }}
        >
          <Icon name="trash" className="size-4" strokeWidth={1.75} /> Supprimer
        </button>
      </div>
    </Sheet>
  )
}

function DayLabel({ day, isToday }: { day: string; isToday: boolean }) {
  const d = parseISO(day)
  return (
    <div className="pt-2 leading-tight" aria-label={isToday ? "Aujourd'hui" : undefined}>
      <p className={`text-[13px] ${isToday ? 'font-semibold text-ink' : 'text-soft'}`}>{format(d, 'EEE', { locale: fr })}</p>
      <p className={`font-display text-[22px] font-semibold ${isToday ? 'chrome-text' : 'text-white/55'}`}>{format(d, 'd')}</p>
    </div>
  )
}

function AddSession({ day, ownerId, count, empty }: { day: string; ownerId: string; count: number; empty: boolean }) {
  const navigate = useNavigate()
  async function add() {
    const s = await putRow('sessions', {
      id: newId(),
      owner_id: ownerId,
      program_id: null,
      title: 'Nouvelle séance',
      scheduled_date: day,
      position: count,
      status: 'planned',
      notes: null,
      started_at: null,
      completed_at: null,
    })
    navigate(`/seance/${s.id}`)
  }
  return (
    <button
      className={`flex items-center gap-1 text-[15px] text-faint ${empty ? 'self-start py-1' : 'size-10 justify-center'}`}
      onClick={add}
      aria-label={`Ajouter une séance le ${day}`}
    >
      <Icon name="plus" className="size-4" strokeWidth={1.75} />
      {empty && <span>Ajouter</span>}
    </button>
  )
}

function DayDrop({
  id,
  className,
  children,
  target = false,
  onPick,
}: {
  id: string
  className: string
  children: ReactNode
  /** Mode « Déplacer » : le jour entier se touche pour y placer la séance. */
  target?: boolean
  onPick?: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div
      ref={setNodeRef}
      data-day={id}
      onClick={target || id.length === 10 ? onPick : undefined}
      role={target ? 'button' : undefined}
      aria-label={target ? `Placer le ${id}` : undefined}
      className={`${className} transition-colors ${isOver ? 'bg-white/10' : ''} ${target ? 'cursor-pointer outline-1 -outline-offset-1 outline-white/25 outline-dashed active:bg-white/15' : ''}`}
    >
      {children}
    </div>
  )
}

function DraggableSession({
  session,
  onOpen,
  onMore,
  mini = false,
  faded = false,
}: {
  session: Session
  onOpen: (s: Session) => void
  onMore?: (s: Session) => void
  mini?: boolean
  faded?: boolean
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: session.id })
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="button"
      data-session={session.id}
      onClick={(e) => {
        e.stopPropagation()
        onOpen(session)
      }}
      className={`touch-manipulation select-none [-webkit-touch-callout:none] ${isDragging || faded ? 'opacity-30' : ''}`}
    >
      {mini ? <MiniChip session={session} /> : <SessionChip session={session} onMore={onMore ? () => onMore(session) : undefined} />}
    </div>
  )
}

function MiniChip({ session }: { session: Session }) {
  // Même code que la tablette : plein = faite, contour = prévue, pâle = sautée.
  const state = sessionState(session)
  const style = state === 'done' ? 'neon-green' : state === 'missed' ? 'neon-red' : 'neon-white'
  return (
    <span className="block p-[3px]" title={session.title}>
      <span className={`block size-3 rounded-[3px] ${style}`} />
      <span className="sr-only">{session.title}</span>
    </span>
  )
}

function SessionChip({ session, lifted = false, onMore }: { session: Session; lifted?: boolean; onMore?: () => void }) {
  const summary = useSessionSummary(session.id)
  return (
    <div className={`rounded-[18px] px-3 py-2 ${lifted ? 'glass-strong' : 'bg-white/[0.05] active:bg-white/10'}`}>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-semibold">{session.title}</p>
        <StatusBadge session={session} />
        {onMore && (
          <button
            className="-mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-soft active:bg-white/10"
            aria-label={`Actions pour ${session.title}`}
            // Ne pas démarrer le glisser-déposer depuis ce bouton
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onMore()
            }}
          >
            <Icon name="more" className="size-5" />
          </button>
        )}
      </div>
      {summary && summary.sets > 0 && (
        <>
          <p className="mt-0.5 text-[13px] text-soft">{summaryText(summary)}</p>
          <div className="mt-1.5">
            <Tablet groups={summary.groups} size={7} missed={sessionState(session) !== 'pending'} />
          </div>
        </>
      )}
    </div>
  )
}
