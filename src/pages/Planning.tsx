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
import { sessionState, StatusBadge, useSessionSummary } from '../components/SessionCard'
import { Tablet } from '../components/Tablet'
import { newId, putRow } from '../db/repo'
import type { Session } from '../db/types'
import { moveSession, toDay } from '../domain/planning'
import { useSessionsBetween, useUnscheduledSessions } from '../hooks/data'

const UNSCHEDULED = 'non-planifiees'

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
        <p className="mt-3 mb-2 text-sm text-faint">Appui long sur une séance pour la déplacer.</p>

        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          {view === 'week' ? (
            <div className="panel">
              {days.map((d) => {
                const day = toDay(d)
                const list = byDay.get(day) ?? []
                return (
                  <DayDrop key={day} id={day} className="grid grid-cols-[3.25rem_1fr] hairline py-2">
                    <DayLabel day={day} isToday={day === today} />
                    <div className="flex min-h-12 items-start gap-2">
                      <div className="flex min-w-0 flex-1 flex-col justify-center self-stretch">
                        {list.map((s) => (
                          <DraggableSession key={s.id} session={s} lastDragEnd={lastDragEnd} />
                        ))}
                        {!list.length && <AddSession day={day} ownerId={activeOwnerId} count={0} empty />}
                      </div>
                      {list.length > 0 && <AddSession day={day} ownerId={activeOwnerId} count={list.length} empty={false} />}
                    </div>
                  </DayDrop>
                )
              })}
            </div>
          ) : (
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
                      className={`flex min-h-16 flex-col items-center border-t border-line pt-1.5 pb-2 ${isSameMonth(d, anchor) ? '' : 'opacity-35'}`}
                    >
                      <button
                        className={`flex size-7 items-center justify-center rounded-full font-display text-[17px] font-medium ${
                          day === today ? 'chrome' : ''
                        }`}
                        onClick={() => go(d, 'week')}
                        aria-label={`Voir la semaine du ${day}`}
                      >
                        {format(d, 'd')}
                      </button>
                      <div className="mt-1 flex flex-wrap justify-center">
                        {list.map((s) => (
                          <DraggableSession key={s.id} session={s} lastDragEnd={lastDragEnd} mini />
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
          )}

          <DayDrop id={UNSCHEDULED} className="mt-6 rounded-[26px] border border-dashed border-white/20 bg-white/[0.03] px-4 py-4">
            <p className="font-semibold">Non planifiées</p>
            <p className="text-sm text-soft">Dépose une séance ici pour la retirer du calendrier.</p>
            <div>
              {unscheduled.map((s) => (
                <DraggableSession key={s.id} session={s} lastDragEnd={lastDragEnd} />
              ))}
            </div>
          </DayDrop>

          <DragOverlay dropAnimation={null}>
            {dragging ? <SessionChip session={dragging} lifted /> : null}
          </DragOverlay>
        </DndContext>
      </div>
    </>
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

function DayDrop({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div ref={setNodeRef} data-day={id} className={`${className} transition-colors ${isOver ? 'bg-white/10' : ''}`}>
      {children}
    </div>
  )
}

function DraggableSession({
  session,
  lastDragEnd,
  mini = false,
}: {
  session: Session
  lastDragEnd: React.RefObject<number>
  mini?: boolean
}) {
  const navigate = useNavigate()
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: session.id })
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="button"
      data-session={session.id}
      onClick={() => {
        if (Date.now() - (lastDragEnd.current ?? 0) > 300) navigate(`/seance/${session.id}`)
      }}
      className={`touch-manipulation select-none [-webkit-touch-callout:none] ${isDragging ? 'opacity-30' : ''}`}
    >
      {mini ? <MiniChip session={session} /> : <SessionChip session={session} />}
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

function SessionChip({ session, lifted = false }: { session: Session; lifted?: boolean }) {
  const summary = useSessionSummary(session.id)
  return (
    <div className={`py-2 ${lifted ? 'glass-strong rounded-[18px] px-3' : ''} ${session.status === 'skipped' ? 'opacity-50' : ''}`}>
      <div className="flex items-baseline gap-3">
        <p className="min-w-0 flex-1 truncate font-semibold">{session.title}</p>
        <StatusBadge session={session} />
      </div>
      {summary && summary.sets > 0 && (
        <div className="mt-1.5">
          <Tablet groups={summary.groups} size={8} missed={sessionState(session) !== 'pending'} />
        </div>
      )}
    </div>
  )
}
