import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ExercisePicker } from '../components/ExercisePicker'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { NumberField, Stepper, TextField } from '../components/Fields'
import { Icon } from '../components/Icon'
import { BackButton, Empty, PageHeader } from '../components/Layout'
import { StatusBadge } from '../components/SessionCard'
import { Sheet } from '../components/Sheet'
import { patchRow, putRow } from '../db/repo'
import type { Exercise, SessionExercise, SetLog } from '../db/types'
import { blankSessionExercise, copySession, deleteSession, repeatWeekly, toDay } from '../domain/planning'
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
  const [actions, setActions] = useState<null | 'menu' | 'duplicate' | 'repeat' | 'copyTo'>(null)
  const [openItem, setOpenItem] = useState<string | null>(null)

  if (session === null) return <Empty icon="calendar" title="Séance introuvable" />
  if (!session || !items) return null

  const save = (changes: Parameters<typeof patchRow<'sessions'>>[2]) => patchRow('sessions', session.id, changes)

  async function addExercise(e: Exercise) {
    const position = (items?.at(-1)?.position ?? -1) + 1
    const row = await putRow('session_exercises', blankSessionExercise(session!.id, session!.owner_id, e, position))
    setPicker(false)
    setOpenItem(row.id)
  }

  async function swap(i: number, j: number) {
    const a = items![i]
    const b = items![j]
    if (!a || !b) return
    await patchRow('session_exercises', a.id, { position: b.position })
    await patchRow('session_exercises', b.id, { position: a.position })
  }

  const volume = totalVolume(logs)

  return (
    <>
      <PageHeader
        title={session.title}
        back={<BackButton onClick={() => navigate(-1)} />}
        right={
          <button className="rounded-full bg-cocoa-800 p-2" onClick={() => setActions('menu')} aria-label="Actions">
            <span className="block px-1 text-lg leading-none">⋯</span>
          </button>
        }
      />
      <div className="flex flex-col gap-4 px-4">
        <div className="card flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <StatusBadge status={session.status} />
            {session.scheduled_date && (
              <span className="text-sm capitalize text-muted">{format(parseISO(session.scheduled_date), 'EEEE d MMMM', { locale: fr })}</span>
            )}
          </div>
          <div>
            <label className="label" htmlFor="title">Nom</label>
            <TextField id="title" value={session.title} onCommit={(title) => save({ title: title || 'Séance' })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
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
            <TextField id="notes" multiline value={session.notes} onCommit={(notes) => save({ notes: notes || null })} placeholder="Échauffement, objectifs, ressenti…" />
          </div>
        </div>

        {session.status === 'done' && (
          <div className="card grid grid-cols-3 text-center">
            <Stat label="Séries" value={String(logs.length)} />
            <Stat label="Volume" value={`${volume.toLocaleString('fr-FR')} kg`} />
            <Stat
              label="Durée"
              value={session.started_at && session.completed_at ? formatDuration((Date.parse(session.completed_at) - Date.parse(session.started_at)) / 1000) : '–'}
            />
          </div>
        )}

        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Exercices</h2>
          {items.length === 0 && <p className="mb-3 text-sm text-muted">Ajoute des exercices à cette séance.</p>}
          <div className="flex flex-col gap-2">
            {items.map((item, i) => (
              <ItemCard
                key={item.id}
                item={item}
                exercise={exercises.get(item.exercise_id)}
                logs={logs.filter((l) => l.session_exercise_id === item.id)}
                open={openItem === item.id}
                onToggle={() => setOpenItem(openItem === item.id ? null : item.id)}
                onUp={i > 0 ? () => swap(i, i - 1) : undefined}
                onDown={i < items.length - 1 ? () => swap(i, i + 1) : undefined}
              />
            ))}
          </div>
          <button className="btn-ghost mt-3 w-full" onClick={() => setPicker(true)}>
            <Icon name="plus" /> Ajouter un exercice
          </button>
        </section>

        <button className="btn-primary sticky bottom-24 z-10 w-full py-4 text-lg shadow-lg shadow-black/40" disabled={!items.length} onClick={() => navigate(`/seance/${session.id}/go`)}>
          <Icon name="play" /> {session.status === 'done' ? 'Revoir / corriger' : session.started_at ? 'Reprendre la séance' : 'Démarrer la séance'}
        </button>
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)} title="Ajouter un exercice" tall>
        <ExercisePicker onPick={addExercise} />
      </Sheet>

      <Sheet open={actions === 'menu'} onClose={() => setActions(null)} title="Actions">
        <div className="flex flex-col gap-2">
          <button className="btn-ghost justify-start" onClick={() => setActions('duplicate')}>
            <Icon name="copy" /> Dupliquer à une autre date
          </button>
          <button className="btn-ghost justify-start" disabled={!session.scheduled_date} onClick={() => setActions('repeat')}>
            <Icon name="repeat" /> Répéter chaque semaine
          </button>
          {isCoach && people.length > 1 && (
            <button className="btn-ghost justify-start" onClick={() => setActions('copyTo')}>
              <Icon name="share" /> Copier vers un athlète
            </button>
          )}
          {session.status !== 'planned' ? (
            <button className="btn-ghost justify-start" onClick={() => { save({ status: 'planned', completed_at: null }); setActions(null) }}>
              <Icon name="refresh" /> Remettre en « prévue »
            </button>
          ) : (
            <button className="btn-ghost justify-start" onClick={() => { save({ status: 'skipped' }); setActions(null) }}>
              <Icon name="skip" /> Marquer comme sautée
            </button>
          )}
          <button
            className="btn-danger justify-start"
            onClick={async () => {
              if (!confirm('Supprimer cette séance ?')) return
              await deleteSession(session.id)
              navigate(-1)
            }}
          >
            <Icon name="trash" /> Supprimer la séance
          </button>
        </div>
      </Sheet>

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
      <p className="text-lg font-bold">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  )
}

export function targetLabel(item: SessionExercise): string {
  const main = item.mode === 'time' ? `${item.sets} × ${formatDuration(item.target_duration_s ?? 0)}` : `${item.sets} × ${item.target_reps || '?'}`
  return [main, item.target_load_kg != null ? `${String(item.target_load_kg).replace('.', ',')} kg` : null].filter(Boolean).join(' · ')
}

function ItemCard({
  item,
  exercise,
  logs,
  open,
  onToggle,
  onUp,
  onDown,
}: {
  item: SessionExercise
  exercise: Exercise | undefined
  logs: SetLog[]
  open: boolean
  onToggle: () => void
  onUp?: () => void
  onDown?: () => void
}) {
  const save = (changes: Partial<SessionExercise>) => patchRow('session_exercises', item.id, changes)
  return (
    <div className="rounded-2xl bg-cocoa-800">
      <button className="flex w-full items-center gap-3 p-3 text-left" onClick={onToggle} aria-expanded={open}>
        <ExerciseThumb exercise={exercise} className="size-12" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{exercise?.name ?? 'Exercice supprimé'}</p>
          <p className="text-sm text-muted">
            {targetLabel(item)}
            {item.rest_s ? ` · repos ${formatDuration(item.rest_s)}` : ''}
          </p>
          {logs.length > 0 && (
            <p className="text-xs text-mint">
              ✓ {logs
                .sort((a, b) => a.set_index - b.set_index)
                .map((l) => (item.mode === 'time' ? formatDuration(l.duration_s ?? 0) : `${l.reps ?? 0}${l.load_kg != null ? `×${String(l.load_kg).replace('.', ',')}` : ''}`))
                .join('  ')}
            </p>
          )}
        </div>
        <Icon name={open ? 'up' : 'down'} className="size-4 text-muted" />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-cocoa-700 p-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-cocoa-950 p-1">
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
                className={`rounded-lg py-1.5 text-sm font-semibold ${item.mode === m ? 'bg-cocoa-600' : 'text-muted'}`}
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
              <NumberField id={`load-${item.id}`} value={item.target_load_kg} onCommit={(v) => save({ target_load_kg: v })} placeholder="—" />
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
          <div className="flex items-center gap-2">
            <button className="btn-ghost px-3" disabled={!onUp} onClick={onUp} aria-label="Monter">
              <Icon name="up" className="size-4" />
            </button>
            <button className="btn-ghost px-3" disabled={!onDown} onClick={onDown} aria-label="Descendre">
              <Icon name="down" className="size-4" />
            </button>
            {exercise && (
              <Link to={`/exercices/${encodeURIComponent(exercise.id)}`} className="btn-ghost flex-1 text-sm">
                Voir l'exercice
              </Link>
            )}
            <button className="btn-danger px-3" onClick={() => save({ deleted: true })} aria-label="Retirer l'exercice">
              <Icon name="trash" className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function DateSheet({
  open,
  title,
  onClose,
  onConfirm,
  people,
}: {
  open: boolean
  title: string
  onClose: () => void
  onConfirm: (day: string, ownerId?: string) => void
  people?: { id: string; name: string }[]
}) {
  const [day, setDay] = useState(toDay(new Date()))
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
      <p className="mb-3 text-sm text-muted">Crée une copie de cette séance le même jour, les semaines suivantes.</p>
      <Stepper label="Semaines" value={weeks} min={1} max={16} onChange={setWeeks} />
      <button className="btn-primary mt-4 w-full" onClick={() => onConfirm(weeks)}>
        Créer {weeks} séance{weeks > 1 ? 's' : ''}
      </button>
    </Sheet>
  )
}
