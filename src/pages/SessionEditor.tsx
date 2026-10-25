import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ExercisePicker } from '../components/ExercisePicker'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { NumberField, Stepper, TextField } from '../components/Fields'
import { Icon, type IconName } from '../components/Icon'
import { BackButton, Empty, IconButton, PageHeader } from '../components/Layout'
import { StatusBadge } from '../components/SessionCard'
import { Sheet } from '../components/Sheet'
import { SetTable } from '../components/SetLogger'
import { Tablet } from '../components/Tablet'
import { patchRow, putRow } from '../db/repo'
import type { Exercise, Session, SessionExercise, SetLog } from '../db/types'
import { blankSessionExercise, copySession, deleteSession, moveSession, repeatWeekly, toDay, validateSession } from '../domain/planning'
import { formatDuration, totalVolume } from '../domain/stats'
import { useExerciseMap, usePrograms, useSession, useSessionItems, useSessionLogs } from '../hooks/data'

export function SessionEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const session = useSession(id)
  const items = useSessionItems(id)
  const logs = useSessionLogs(id) ?? []
  const exercises = useExerciseMap()
  const programs = usePrograms(session?.owner_id ?? '') ?? []
  const { people, isCoach, me } = useAuth()
  const [picker, setPicker] = useState(false)
  const [actions, setActions] = useState<null | 'menu' | 'duplicate' | 'repeat' | 'copyTo' | 'move'>(null)
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [replacing, setReplacing] = useState<SessionExercise | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ item: SessionExercise; logIds: string[] } | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // Le bandeau « Annuler » disparaît après quelques secondes.
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 6000)
    return () => clearTimeout(t)
  }, [undo])

  if (session === null) return <Empty icon="calendar" title="Séance introuvable" />
  if (!session || !items) return null

  const save = (changes: Parameters<typeof patchRow<'sessions'>>[2]) => patchRow('sessions', session.id, changes)

  async function addExercise(e: Exercise) {
    const position = (items?.at(-1)?.position ?? -1) + 1
    const row = await putRow('session_exercises', blankSessionExercise(session!.id, session!.owner_id, e, position))
    setPicker(false)
    setOpenItem(row.id)
  }

  /** Remplace l'exercice d'une ligne en gardant séries, charges et réglages. */
  async function replaceExercise(item: SessionExercise, e: Exercise) {
    await patchRow('session_exercises', item.id, {
      exercise_id: e.id,
      ...(e.mode !== item.mode
        ? { mode: e.mode, target_duration_s: e.mode === 'time' ? 30 : null, target_reps: e.mode === 'reps' ? '10' : null }
        : {}),
    })
    for (const l of logs.filter((x) => x.session_exercise_id === item.id)) await patchRow('set_logs', l.id, { exercise_id: e.id })
    setReplacing(null)
  }

  // --- Glisser-déposer : changer l'ordre, ou jeter dans la poubelle -------------
  async function onDragEnd(e: DragEndEvent) {
    setDragId(null)
    if (!e.over || !items) return
    const item = items.find((x) => x.id === e.active.id)
    if (!item) return
    if (e.over.id === TRASH) {
      const itemLogs = logs.filter((l) => l.session_exercise_id === item.id)
      await patchRow('session_exercises', item.id, { deleted: true })
      for (const l of itemLogs) await patchRow('set_logs', l.id, { deleted: true })
      setUndo({ item, logIds: itemLogs.map((l) => l.id) })
      navigator.vibrate?.(15)
      return
    }
    const from = items.findIndex((x) => x.id === e.active.id)
    const to = items.findIndex((x) => x.id === e.over!.id)
    if (from < 0 || to < 0 || from === to) return
    const next = arrayMove(items, from, to)
    for (const [i, x] of next.entries()) if (x.position !== i) await patchRow('session_exercises', x.id, { position: i })
  }

  async function undoDelete() {
    if (!undo) return
    await patchRow('session_exercises', undo.item.id, { deleted: false })
    for (const id of undo.logIds) await patchRow('set_logs', id, { deleted: false })
    setUndo(null)
  }

  const volume = totalVolume(logs)

  return (
    <>
      <PageHeader
        title={session.title}
        subtitle={
          <span className="flex flex-wrap items-baseline gap-x-3">
            {session.scheduled_date ? (
              <span className="first-letter:uppercase">{format(parseISO(session.scheduled_date), 'EEEE d MMMM', { locale: fr })}</span>
            ) : (
              <span>Non planifiée</span>
            )}
            <StatusBadge session={session} />
          </span>
        }
        back={<BackButton onClick={() => navigate(-1)} />}
        right={<IconButton icon="more" label="Actions" onClick={() => setActions('menu')} />}
      />
      <div className="flex flex-col gap-8 px-4">
        <div className="flex flex-col gap-2">
          <button className="btn-primary w-full" disabled={!items.length} onClick={() => navigate(`/seance/${session.id}/go`)}>
            {session.status === 'done' ? 'Revoir ou corriger' : session.started_at ? 'Reprendre la séance' : 'Démarrer la séance'}
          </button>
          {session.status !== 'done' ? (
            <button className="btn neon-green w-full" disabled={!items.length} onClick={() => validateSession(session.id)}>
              <Icon name="check" className="size-5" strokeWidth={2.5} /> Valider la séance
            </button>
          ) : (
            <button className="btn-quiet self-center" onClick={() => save({ status: 'planned', completed_at: null })}>
              Annuler la validation
            </button>
          )}
          <p className="text-center text-sm text-faint">Touche un exercice pour noter tes charges ou le modifier.</p>
        </div>

        {session.status === 'done' && (
          <div className="glass grid grid-cols-3 rounded-[26px] px-4 py-4">
            <Stat label="séries" value={String(logs.length)} />
            <Stat label="kg soulevés" value={volume.toLocaleString('fr-FR')} />
            <Stat
              label="durée"
              value={session.started_at && session.completed_at ? formatDuration((Date.parse(session.completed_at) - Date.parse(session.started_at)) / 1000) : '–'}
            />
          </div>
        )}

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="section">Exercices</h2>
            {items.length > 0 && <span className="text-sm text-soft">{items.reduce((n, x) => n + x.sets, 0)} séries</span>}
          </div>
          {items.length === 0 && <p className="mt-1 text-soft">Ajoute le premier exercice de la séance.</p>}
          {items.length > 1 && <p className="mt-1 text-sm text-faint">Glisse la poignée ⠿ pour changer l'ordre, ou jusqu'à la poubelle pour retirer.</p>}
          {items.length > 0 && (
            <DndContext
              sensors={sensors}
              collisionDetection={trashFirst}
              onDragStart={(e) => {
                setDragId(String(e.active.id))
                setOpenItem(null)
                navigator.vibrate?.(10)
              }}
              onDragEnd={onDragEnd}
              onDragCancel={() => setDragId(null)}
            >
              <SortableContext items={items.map((x) => x.id)} strategy={verticalListSortingStrategy}>
                <div className="panel mt-3">
                  {items.map((item) => (
                    <ItemCard
                      key={item.id}
                      session={session}
                      onReplace={() => setReplacing(item)}
                      item={item}
                      exercise={exercises.get(item.exercise_id)}
                      finished={session.status !== 'planned'}
                      logs={logs.filter((l) => l.session_exercise_id === item.id)}
                      open={openItem === item.id}
                      onToggle={() => setOpenItem(openItem === item.id ? null : item.id)}
                    />
                  ))}
                </div>
              </SortableContext>
              <DragOverlay dropAnimation={null}>
                {dragId ? <DragChip exercise={exercises.get(items.find((x) => x.id === dragId)?.exercise_id ?? '')} /> : null}
              </DragOverlay>
              {dragId && <TrashZone />}
            </DndContext>
          )}
          {undo && (
            <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-40 px-4" role="status">
              <div className="glass-strong mx-auto flex max-w-md items-center gap-3 rounded-[22px] px-4 py-3">
                <p className="min-w-0 flex-1 truncate text-[15px]">« {exercises.get(undo.item.exercise_id)?.name ?? 'Exercice'} » retiré</p>
                <button className="btn-quiet min-h-9 px-2 font-semibold text-ink" onClick={undoDelete}>
                  Annuler
                </button>
              </div>
            </div>
          )}
          <button className="btn-ghost mt-4" onClick={() => setPicker(true)}>
            <Icon name="plus" className="size-[18px]" strokeWidth={1.75} /> Ajouter un exercice
          </button>
        </section>

        <section>
          <h2 className="section">Détails</h2>
          <div className="panel mt-3 flex flex-col gap-4 py-4">
            <div>
              <label className="label" htmlFor="title">Nom</label>
              <TextField id="title" value={session.title} onCommit={(title) => save({ title: title || 'Séance' })} />
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <label className="label" htmlFor="date">Date</label>
                <input
                  id="date"
                  type="date"
                  className="field"
                  value={session.scheduled_date ?? ''}
                  onChange={(e) => save({ scheduled_date: e.target.value || null })}
                />
              </div>
              <div>
                <label className="label" htmlFor="program">Programme</label>
                <select
                  id="program"
                  className="field"
                  value={session.program_id ?? ''}
                  onChange={(e) => save({ program_id: e.target.value || null })}
                >
                  <option value="">Aucun</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="notes">Notes</label>
              <TextField id="notes" multiline value={session.notes} onCommit={(notes) => save({ notes: notes || null })} placeholder="Échauffement, objectif, ressenti" />
            </div>
          </div>
        </section>
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)} title="Ajouter un exercice" tall>
        <ExercisePicker onPick={addExercise} />
      </Sheet>
      <Sheet open={!!replacing} onClose={() => setReplacing(null)} title="Remplacer par" tall>
        <ExercisePicker onPick={(e) => replacing && replaceExercise(replacing, e)} />
      </Sheet>

      <Sheet open={actions === 'menu'} onClose={() => setActions(null)} title="Séance">
        <div className="flex flex-col">
          <MenuRow icon="move" onClick={() => setActions('move')}>Déplacer à une autre date</MenuRow>
          <MenuRow icon="copy" onClick={() => setActions('duplicate')}>Dupliquer à une autre date</MenuRow>
          <MenuRow icon="repeat" disabled={!session.scheduled_date} onClick={() => setActions('repeat')}>Répéter chaque semaine</MenuRow>
          {isCoach && people.length > 1 && <MenuRow icon="share" onClick={() => setActions('copyTo')}>Copier vers un athlète</MenuRow>}
          {session.status !== 'planned' ? (
            <MenuRow icon="refresh" onClick={() => { save({ status: 'planned', completed_at: null }); setActions(null) }}>Remettre en prévue</MenuRow>
          ) : (
            <>
              <MenuRow icon="check" onClick={async () => { if (await validateSession(session.id)) setActions(null) }}>Valider la séance</MenuRow>
              <MenuRow icon="skip" onClick={() => { save({ status: 'skipped' }); setActions(null) }}>Marquer comme sautée</MenuRow>
            </>
          )}
          <MenuRow
            icon="trash"
            danger
            onClick={async () => {
              if (!confirm('Supprimer cette séance ?')) return
              await deleteSession(session.id)
              navigate(-1)
            }}
          >
            Supprimer la séance
          </MenuRow>
        </div>
      </Sheet>

      <DateSheet
        open={actions === 'move'}
        title="Déplacer la séance"
        initial={session.scheduled_date ?? undefined}
        onClose={() => setActions(null)}
        onConfirm={async (day) => {
          await moveSession(session.id, day)
          setActions(null)
        }}
      />
      <DateSheet
        open={actions === 'duplicate'}
        title="Dupliquer la séance"
        onClose={() => setActions(null)}
        onConfirm={async (day) => {
          const nid = await copySession(session.id, { day })
          setActions(null)
          navigate(`/seance/${nid}`, { replace: true })
        }}
      />
      <RepeatSheet
        open={actions === 'repeat'}
        onClose={() => setActions(null)}
        onConfirm={async (weeks) => {
          await repeatWeekly(session.id, weeks)
          setActions(null)
        }}
      />
      <DateSheet
        open={actions === 'copyTo'}
        title="Copier vers un athlète"
        people={people.filter((p) => p.id !== session.owner_id).map((p) => ({ id: p.id, name: p.id === me?.id ? 'Moi' : p.display_name }))}
        onClose={() => setActions(null)}
        onConfirm={async (day, ownerId) => {
          await copySession(session.id, { day, ownerId, programId: null })
          setActions(null)
          alert('Séance copiée ✓')
        }}
      />
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="chrome-text font-display text-[30px] leading-none font-semibold">{value}</p>
      <p className="mt-1 text-sm text-soft">{label}</p>
    </div>
  )
}

export function MenuRow({
  icon,
  children,
  onClick,
  danger = false,
  disabled = false,
}: {
  icon: IconName
  children: ReactNode
  onClick: () => void
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      className={`flex items-center gap-3 py-3.5 text-left hairline last:border-b-0 disabled:opacity-40 ${danger ? 'text-raspberry' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} className="size-5" strokeWidth={1.75} />
      {children}
    </button>
  )
}

export function targetLabel(item: SessionExercise): string {
  const main = item.mode === 'time' ? `${item.sets} × ${formatDuration(item.target_duration_s ?? 0)}` : `${item.sets} × ${item.target_reps || '?'}`
  return [main, item.target_load_kg != null ? `${String(item.target_load_kg).replace('.', ',')} kg` : null].filter(Boolean).join(', ')
}

function ItemCard({
  session,
  item,
  exercise,
  logs,
  open,
  onToggle,
  onReplace,
  finished,
}: {
  session: Session
  item: SessionExercise
  exercise: Exercise | undefined
  logs: SetLog[]
  open: boolean
  onToggle: () => void
  onReplace: () => void
  finished: boolean
}) {
  const save = (changes: Partial<SessionExercise>) => patchRow('session_exercises', item.id, changes)
  // Onglet ouvert par défaut : la saisie des charges si la séance a commencé, sinon les réglages.
  const [tab, setTab] = useState<'log' | 'edit'>(logs.length || session.started_at || session.status !== 'planned' ? 'log' : 'edit')
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`hairline ${isDragging ? 'relative z-10 opacity-30' : ''}`}
    >
      <div className="flex items-center gap-1">
      <button
        ref={setActivatorNodeRef}
        {...listeners}
        {...attributes}
        className="-ml-2 flex h-12 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-faint select-none [-webkit-touch-callout:none] active:text-ink"
        aria-label={`Déplacer ou retirer ${exercise?.name ?? "l'exercice"}`}
      >
        <Icon name="grip" className="size-5" />
      </button>
      <button className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left" onClick={onToggle} aria-expanded={open}>
        <ExerciseThumb exercise={exercise} className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 leading-snug font-semibold">{exercise?.name ?? 'Exercice supprimé'}</p>
          <p className="text-sm text-soft">
            {targetLabel(item)}
            {item.rest_s ? `, repos ${formatDuration(item.rest_s)}` : ''}
          </p>
          {logs.length > 0 && (
            <p className="glow-green text-sm">
              {[...logs]
                .sort((a, b) => a.set_index - b.set_index)
                .map((l) => (item.mode === 'time' ? formatDuration(l.duration_s ?? 0) : `${l.reps ?? 0}${l.load_kg != null ? ` × ${String(l.load_kg).replace('.', ',')}` : ''}`))
                .join(', ')}
            </p>
          )}
        </div>
        <span className="max-w-16 shrink-0">
          <Tablet groups={[{ total: item.sets, done: logs.length }]} size={7} missed={finished} />
        </span>
        <Icon name={open ? 'up' : 'down'} className="size-4 shrink-0 text-faint" strokeWidth={1.75} />
      </button>
      </div>
      {open && (
        <div className="flex flex-col gap-4 pb-5">
          <div className="glass flex self-start rounded-full p-1">
            {(['log', 'edit'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                aria-pressed={tab === t}
                className={`rounded-full px-4 py-1.5 text-[15px] transition ${tab === t ? 'chrome font-semibold' : 'text-soft'}`}
              >
                {t === 'log' ? 'Mes charges' : 'Réglages'}
              </button>
            ))}
          </div>

          {tab === 'log' ? (
            <SetTable session={session} item={item} exercise={exercise} logs={logs} />
          ) : (
            <>
              <div className="glass flex self-start rounded-full p-1">
                {(['reps', 'time'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() =>
                      save({
                        mode: m,
                        target_duration_s: m === 'time' ? (item.target_duration_s ?? 30) : item.target_duration_s,
                        target_reps: m === 'reps' ? (item.target_reps ?? '10') : item.target_reps,
                      })
                    }
                    aria-pressed={item.mode === m}
                    className={`rounded-full px-4 py-1.5 text-[15px] transition ${item.mode === m ? 'chrome font-semibold' : 'text-soft'}`}
                  >
                    {m === 'reps' ? 'Répétitions' : 'Durée'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="label">Séries</span>
                  <Stepper label="Séries" value={item.sets} min={1} max={20} onChange={(sets) => save({ sets })} />
                </div>
                {item.mode === 'reps' ? (
                  <div>
                    <label className="label" htmlFor={`reps-${item.id}`}>Reps</label>
                    <TextField id={`reps-${item.id}`} value={item.target_reps} onCommit={(target_reps) => save({ target_reps: target_reps || null })} placeholder="10 ou 8-12" />
                  </div>
                ) : (
                  <div>
                    <label className="label" htmlFor={`dur-${item.id}`}>Durée (s)</label>
                    <NumberField id={`dur-${item.id}`} decimal={false} value={item.target_duration_s} onCommit={(v) => save({ target_duration_s: v })} />
                  </div>
                )}
                <div>
                  <label className="label" htmlFor={`load-${item.id}`}>Charge (kg)</label>
                  <NumberField id={`load-${item.id}`} value={item.target_load_kg} onCommit={(v) => save({ target_load_kg: v })} placeholder="Libre" />
                </div>
                <div>
                  <label className="label" htmlFor={`rest-${item.id}`}>Repos (s)</label>
                  <NumberField id={`rest-${item.id}`} decimal={false} value={item.rest_s} onCommit={(v) => save({ rest_s: v })} />
                </div>
                <div className="col-span-2">
                  <label className="label" htmlFor={`tempo-${item.id}`}>Tempo (descente-pause-montée)</label>
                  <TextField id={`tempo-${item.id}`} value={item.tempo} onCommit={(tempo) => save({ tempo: tempo || null })} placeholder="ex. 3-0-1" />
                </div>
                <div className="col-span-2">
                  <label className="label" htmlFor={`notes-${item.id}`}>Consigne</label>
                  <TextField id={`notes-${item.id}`} value={item.notes} onCommit={(notes) => save({ notes: notes || null })} placeholder="ex. dernière série à l'échec" />
                </div>
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-ghost min-h-10 px-4 text-[15px]" onClick={onReplace}>
              <Icon name="swap" className="size-4" strokeWidth={1.75} /> Remplacer
            </button>
            {exercise && (
              <Link to={`/exercices/${encodeURIComponent(exercise.id)}`} className="btn-ghost min-h-10 px-4 text-[15px]">
                Fiche
              </Link>
            )}
            <button
              className="btn-ghost min-h-10 px-4 text-[15px] text-raspberry"
              onClick={() => {
                const warn = logs.length ? ` Les ${logs.length} série(s) notée(s) seront aussi supprimées.` : ''
                if (confirm(`Supprimer « ${exercise?.name ?? 'cet exercice'} » de la séance ?${warn}`)) {
                  void save({ deleted: true })
                  for (const l of logs) void patchRow('set_logs', l.id, { deleted: true })
                }
              }}
              aria-label="Supprimer l'exercice"
            >
              <Icon name="trash" className="size-4" strokeWidth={1.75} /> Supprimer
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const TRASH = 'poubelle'

/** La poubelle a la priorité dès que le doigt est dessus ; sinon, l'emplacement le plus proche. */
const trashFirst: CollisionDetection = (args) => {
  const onTrash = pointerWithin(args).filter((c) => c.id === TRASH)
  return onTrash.length ? onTrash : closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.id !== TRASH) })
}

/** Zone de suppression, affichée pendant le glisser. */
function TrashZone() {
  const { setNodeRef, isOver } = useDroppable({ id: TRASH })
  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-40 flex justify-center px-4">
      <div
        ref={setNodeRef}
        className={`flex items-center gap-2 rounded-full px-6 py-4 font-semibold transition-all ${
          isOver ? 'neon-red scale-110' : 'border border-[#ff2e55]/60 bg-[#1a0b0f] text-raspberry shadow-[0_10px_40px_rgba(0,0,0,0.7)]'
        }`}
      >
        <Icon name="trash" className="size-5" strokeWidth={1.75} />
        {isOver ? 'Lâcher pour retirer' : 'Glisser ici pour retirer'}
      </div>
    </div>
  )
}

/** Aperçu de l'exercice qui suit le doigt. */
function DragChip({ exercise }: { exercise: Exercise | undefined }) {
  return (
    <div className="flex items-center gap-3 rounded-[18px] border border-white/20 bg-[#1c1c1f] px-3 py-2 shadow-[0_20px_50px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.2)]">
      <ExerciseThumb exercise={exercise} className="size-10" />
      <p className="truncate font-semibold">{exercise?.name ?? 'Exercice'}</p>
    </div>
  )
}

function DateSheet({
  open,
  title,
  onClose,
  onConfirm,
  people,
  initial,
}: {
  open: boolean
  title: string
  onClose: () => void
  onConfirm: (day: string, ownerId?: string) => void
  people?: { id: string; name: string }[]
  initial?: string
}) {
  const [day, setDay] = useState(initial ?? toDay(new Date()))
  const [owner, setOwner] = useState('')
  const target = owner || people?.[0]?.id
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-3">
        {people && (
          <div>
            <label className="label" htmlFor="copy-owner">Athlète</label>
            <select id="copy-owner" className="field" value={target} onChange={(e) => setOwner(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="copy-day">Date</label>
          <input id="copy-day" type="date" className="field" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <button className="btn-primary" disabled={!day} onClick={() => onConfirm(day, target)}>
          Valider
        </button>
      </div>
    </Sheet>
  )
}

function RepeatSheet({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (weeks: number) => void }) {
  const [weeks, setWeeks] = useState(4)
  return (
    <Sheet open={open} onClose={onClose} title="Répéter chaque semaine">
      <p className="mb-4 text-soft">Une copie de cette séance, le même jour, chaque semaine suivante.</p>
      <Stepper label="Semaines" value={weeks} min={1} max={16} onChange={setWeeks} />
      <button className="btn-primary mt-4 w-full" onClick={() => onConfirm(weeks)}>
        Créer {weeks} séance{weeks > 1 ? 's' : ''}
      </button>
    </Sheet>
  )
}
