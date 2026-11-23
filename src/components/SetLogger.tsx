import { useMemo, useRef } from 'react'
import { db } from '../db/db'
import { newId, patchRow, putRow } from '../db/repo'
import type { Exercise, PlannedSet, Session, SessionExercise, SetLog } from '../db/types'
import { planOf } from '../domain/plan'
import { formatDuration, lastPerformance } from '../domain/stats'
import { useExerciseLogs } from '../hooks/data'
import { Icon } from './Icon'
import { DurationSpin, NumberSpin } from './Spin'

// --- Son (débloqué au premier tap, exigé par iOS) ----------------------------
let audio: AudioContext | null = null
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    /* pas de son disponible */
  }
}
export const getAudio = () => audio

/**
 * Saisie des séries d'un exercice : charge et reps (ou durée) par série, validées une à une.
 * Sert pendant la séance et depuis la page de la séance.
 */
export async function logSet(
  session: Session,
  item: SessionExercise,
  setIndex: number,
  values: Pick<SetLog, 'reps' | 'load_kg' | 'duration_s'>,
  existing: SetLog[],
) {
  const cur = existing.find((l) => l.session_exercise_id === item.id && l.set_index === setIndex)
  if (cur) {
    await patchRow('set_logs', cur.id, { ...values, done_at: cur.done_at })
    return
  }
  await putRow('set_logs', {
    id: newId(),
    owner_id: session.owner_id,
    session_id: session.id,
    session_exercise_id: item.id,
    exercise_id: item.exercise_id,
    set_index: setIndex,
    rpe: null,
    done_at: new Date().toISOString(),
    ...values,
  })
}

/**
 * Tableau des séries d'un exercice. Chaque ligne = une série prévue (reps, charge ou durée),
 * modifiable avec − / + et enregistrée tout de suite, même si la séance n'est pas faite.
 * ✓ valide la série (elle compte dans le suivi), − supprime la ligne.
 */
export function SetTable({
  session,
  item,
  logs,
  onLogged,
  onStartWork,
}: {
  session: Session
  item: SessionExercise
  exercise?: Exercise | undefined
  logs: SetLog[]
  /** Après la validation d'une série (lance le repos pendant la séance). */
  onLogged?: (setIndex: number) => void
  /** Chrono des exercices en durée ; absent hors séance. */
  onStartWork?: (setIndex: number) => void
}) {
  const history = useExerciseLogs(session.owner_id, item.exercise_id) ?? []
  const previous = useMemo(() => lastPerformance(history, session.id), [history, session.id])
  const plan = planOf(item)
  const rows = Math.max(plan.length, ...logs.map((l) => l.set_index + 1))
  const isTime = item.mode === 'time'
  const logAt = (i: number) => logs.find((l) => l.set_index === i)
  // Valeurs tapées pas encore relues de la base : ✓ juste après une saisie doit les prendre.
  const pending = useRef(new Map<string, number | null>())
  const current = (i: number, field: keyof PlannedSet, shown: number | null) => {
    const k = `${i}:${field}`
    return pending.current.has(k) ? pending.current.get(k)! : shown
  }

  /** Enregistre le plan (et le nombre de séries) ; une série déjà faite suit la modification. */
  // Les écritures passent une par une, chacune relit l'état à jour dans la base : taper la
  // série 2 puis aussitôt la série 3 ne doit pas remettre l'ancienne valeur de la série 2.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const run = (fn: () => Promise<void>) => (queue.current = queue.current.then(fn, fn))
  async function fresh() {
    const cur = (await db.session_exercises.get(item.id)) ?? item
    const ls = (await db.set_logs.where('session_id').equals(session.id).toArray()).filter((l) => !l.deleted && l.session_exercise_id === item.id)
    const p = planOf(cur)
    const n = Math.max(p.length, ...ls.map((l) => l.set_index + 1))
    return { plan: Array.from({ length: n }, (_, k) => ({ ...(p[k] ?? p.at(-1)!) })), logs: ls }
  }

  function setValue(i: number, field: keyof PlannedSet, v: number | null) {
    pending.current.set(`${i}:${field}`, v)
    return run(async () => {
      const { plan: next, logs: ls } = await fresh()
      if (!next[i]) return
      const old = next[i][field]
      next[i][field] = v
      // Changer la charge d'une série la reporte sur les suivantes qui avaient la même (ou aucune).
      if (field === 'load_kg')
        for (let k = i + 1; k < next.length; k++)
          if (!ls.some((l) => l.set_index === k) && (next[k].load_kg === old || next[k].load_kg == null)) {
            next[k].load_kg = v
            pending.current.set(`${k}:load_kg`, v)
          }
      await patchRow('session_exercises', item.id, { set_plan: next, sets: next.length })
      const log = ls.find((l) => l.set_index === i)
      if (log) await patchRow('set_logs', log.id, { [field]: v })
    })
  }

  function addRow() {
    pending.current.clear()
    return run(async () => {
      const { plan: cur } = await fresh()
      const next = [...cur, { ...cur.at(-1)! }]
      await patchRow('session_exercises', item.id, { set_plan: next, sets: next.length })
    })
  }

  function removeRow(i: number) {
    pending.current.clear()
    return run(async () => {
      const { plan: cur, logs: ls } = await fresh()
      const next = cur.filter((_, k) => k !== i)
      await patchRow('session_exercises', item.id, { set_plan: next, sets: next.length })
      for (const l of ls) {
        if (l.set_index === i) await patchRow('set_logs', l.id, { deleted: true })
        else if (l.set_index > i) await patchRow('set_logs', l.id, { set_index: l.set_index - 1 })
      }
    })
  }

  return (
    <div>
      {previous.length > 0 && (
        <p className="mb-3 text-sm text-soft">
          Dernière fois ({previous[0].done_at.slice(8, 10)}/{previous[0].done_at.slice(5, 7)}) :{' '}
          {previous
            .map((l) => (isTime ? formatDuration(l.duration_s ?? 0) : `${l.reps ?? 0}${l.load_kg != null ? ` × ${String(l.load_kg).replace('.', ',')} kg` : ''}`))
            .join(', ')}
        </p>
      )}
      <div className="mb-1.5 grid grid-cols-[1.25rem_1fr_1fr_2.75rem_2rem] gap-1.5 text-center text-[13px] text-soft">
        <span className="text-left">#</span>
        {isTime ? (
          <span className="col-span-2">Durée</span>
        ) : (
          <>
            <span>kg</span>
            <span>Reps</span>
          </>
        )}
        <span />
        <span />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: rows }, (_, i) => {
          const p = plan[i] ?? plan.at(-1)!
          const log = logAt(i)
          const done = !!log
          const shown = { reps: log?.reps ?? p.reps, load_kg: log?.load_kg ?? p.load_kg, duration_s: log?.duration_s ?? p.duration_s }
          const prev = previous.find((l) => l.set_index === i) ?? previous.at(-1)
          return (
            <div key={i} className="grid grid-cols-[1.25rem_1fr_1fr_2.75rem_2rem] items-center gap-1.5" data-testid={`set-${i}`}>
              <span className={`font-display text-[17px] font-medium ${done ? 'glow-green' : 'text-soft'}`}>{i + 1}</span>
              {isTime ? (
                <div className="col-span-2">
                  <DurationSpin label={`Durée série ${i + 1}`} value={shown.duration_s} done={done} onCommit={(v) => setValue(i, 'duration_s', v)} />
                </div>
              ) : (
                <>
                  <NumberSpin
                    label={`Charge série ${i + 1} (kg)`}
                    value={shown.load_kg}
                    placeholder={prev?.load_kg ?? null}
                    step={2.5}
                    max={1000}
                    decimal
                    done={done}
                    onCommit={(v) => setValue(i, 'load_kg', v)}
                  />
                  <NumberSpin
                    label={`Reps série ${i + 1}`}
                    value={shown.reps}
                    placeholder={prev?.reps ?? null}
                    max={200}
                    done={done}
                    onCommit={(v) => setValue(i, 'reps', v)}
                  />
                </>
              )}
              {isTime && onStartWork && !done ? (
                <button className="flex size-11 items-center justify-center rounded-full neon-white text-ink" onClick={() => onStartWork(i)} aria-label={`Lancer le chrono de la série ${i + 1}`}>
                  <Icon name="play" className="size-5" strokeWidth={1.75} />
                </button>
              ) : (
                <button
                  aria-label={done ? `Annuler la série ${i + 1}` : `Valider la série ${i + 1}`}
                  onClick={async () => {
                    if (done) return patchRow('set_logs', log!.id, { deleted: true })
                    unlockAudio()
                    const load = current(i, 'load_kg', shown.load_kg)
                    const reps = current(i, 'reps', shown.reps)
                    await logSet(
                      session,
                      item,
                      i,
                      isTime
                        ? { duration_s: current(i, 'duration_s', shown.duration_s), reps: null, load_kg: null }
                        : { load_kg: load ?? prev?.load_kg ?? null, reps: reps ?? prev?.reps ?? null, duration_s: null },
                      logs,
                    )
                    onLogged?.(i)
                  }}
                  className={`flex size-11 items-center justify-center rounded-full transition ${done ? 'neon-green' : 'neon-white text-ink'}`}
                >
                  <Icon name="check" className="size-5" strokeWidth={2.25} />
                </button>
              )}
              <button
                aria-label={`Supprimer la série ${i + 1}`}
                disabled={rows <= 1}
                onClick={() => removeRow(i)}
                className="flex size-8 items-center justify-center justify-self-end rounded-full border border-[#ff2e55]/70 text-raspberry active:bg-[#ff2e55]/20 disabled:opacity-25"
              >
                <Icon name="minus" className="size-4" strokeWidth={2.25} />
              </button>
            </div>
          )
        })}
      </div>
      <button className="mt-3 flex items-center gap-1.5 py-2 text-[15px] text-soft" onClick={addRow}>
        <Icon name="plus" className="size-4" strokeWidth={1.75} /> Ajouter une série
      </button>
    </div>
  )
}
