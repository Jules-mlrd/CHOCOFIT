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
import { StatusBadge, useSessionSummary } from '../components/SessionCard'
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
        <div className="mb-3 flex items-center gap-2">
          <button className="rounded-full bg-cocoa-800 p-2" onClick={() => step(-1)} aria-label="Précédent">
            <Icon name="left" />
          </button>
          <p className="flex-1 text-center font-semibold capitalize">{title}</p>
          <button className="rounded-full bg-cocoa-800 p-2" onClick={() => step(1)} aria-label="Suivant">
            <Icon name="right" />
          </button>
        </div>
        <div className="mb-4 flex gap-2">
          <div className="grid flex-1 grid-cols-2 rounded-xl bg-cocoa-800 p-1">
            {(['week', 'month'] as const).map((v) => (
              <button
                key={v}
                onClick={() => go(anchor, v)}
                className={`rounded-lg py-1.5 text-sm font-semibold ${view === v ? 'bg-cocoa-600' : 'text-muted'}`}
              >
                {v === 'week' ? 'Semaine' : 'Mois'}
              </button>
            ))}
          </div>
          <button className="rounded-xl bg-cocoa-800 px-3 text-sm font-semibold" onClick={() => go(new Date())}>
            Aujourd'hui
          </button>
        </div>
        <p className="mb-3 text-xs text-muted">Astuce : appui long sur une séance pour la déplacer.</p>

        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          {view === 'week' ? (
            <div className="flex flex-col gap-2">
              {days.map((d) => {
                const day = toDay(d)
                return (
                  <DayDrop key={day} id={day} className="rounded-2xl bg-cocoa-800/60 p-3">
                    <DayHeader day={day} isToday={day === today} ownerId={activeOwnerId} count={byDay.get(day)?.length ?? 0} />
                    <div className="mt-2 flex flex-col gap-2">
                      {(byDay.get(day) ?? []).map((s) => (
                        <DraggableSession key={s.id} session={s} lastDragEnd={lastDragEnd} />
                      ))}
                    </div>
                  </DayDrop>
                )
              })}
            </div>
          ) : (
            <div>
              <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-muted">
                {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l, i) => (
                  <span key={i}>{l}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {days.map((d) => {
                  const day = toDay(d)
                  const list = byDay.get(day) ?? []
                  return (
                    <DayDrop
                      key={day}
                      id={day}
                      className={`min-h-20 rounded-lg p-1 ${isSameMonth(d, anchor) ? 'bg-cocoa-800' : 'bg-cocoa-800/30 opacity-60'}`}
                    >
                      <button
                        className={`mb-1 flex size-6 items-center justify-center rounded-full text-xs font-semibold ${
                          day === today ? 'bg-caramel text-cocoa-950' : ''
                        }`}
                        onClick={() => go(d, 'week')}
                        aria-label={`Voir la semaine du ${day}`}
                      >
                        {format(d, 'd')}
                      </button>
                      <div className="flex flex-col gap-0.5">
                        {list.map((s) => (
                          <DraggableSession key={s.id} session={s} lastDragEnd={lastDragEnd} mini />
                        ))}
                      </div>
                    </DayDrop>
                  )
                })}
              </div>
            </div>
          )}

          <DayDrop id={UNSCHEDULED} className="mt-6 rounded-2xl border border-dashed border-cocoa-600 p-3">
            <p className="text-sm font-semibold text-muted">Séances non planifiées</p>
            <p className="mb-2 text-xs text-muted">Dépose une séance ici pour la retirer du calendrier.</p>
            <div className="flex flex-col gap-2">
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

function DayHeader({ day, isToday, ownerId, count }: { day: string; isToday: boolean; ownerId: string; count: number }) {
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
    <div className="flex items-center justify-between">
      <p className={`text-sm font-semibold capitalize ${isToday ? 'text-caramel' : 'text-muted'}`}>
        {format(parseISO(day), 'EEEE d', { locale: fr })}
        {isToday && " · aujourd'hui"}
      </p>
      <button className="rounded-full p-1.5 text-muted" onClick={add} aria-label={`Ajouter une séance le ${day}`}>
        <Icon name="plus" className="size-4" />
      </button>
    </div>
  )
}

function DayDrop({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div ref={setNodeRef} data-day={id} className={`${className} transition ${isOver ? 'ring-2 ring-caramel' : ''}`}>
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
  const color = session.status === 'done' ? 'bg-mint/80' : session.status === 'skipped' ? 'bg-cocoa-500' : 'bg-caramel'
  return <div className={`truncate rounded px-1 py-0.5 text-[10px] font-semibold leading-tight text-cocoa-950 ${color}`}>{session.title}</div>
}

function SessionChip({ session, lifted = false }: { session: Session; lifted?: boolean }) {
  const summary = useSessionSummary(session.id)
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border-l-4 bg-cocoa-700 px-3 py-2.5 ${
        session.status === 'done' ? 'border-mint' : session.status === 'skipped' ? 'border-cocoa-500' : 'border-caramel'
      } ${lifted ? 'scale-105 shadow-2xl shadow-black/60' : ''}`}
    >
      <Icon name="grip" className="size-4 shrink-0 text-muted" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{session.title}</p>
        {summary && (
          <p className="text-xs text-muted">
            {summary.count} exercice{summary.count > 1 ? 's' : ''} · {summary.sets} séries
          </p>
        )}
      </div>
      <StatusBadge status={session.status} />
    </div>
  )
}
