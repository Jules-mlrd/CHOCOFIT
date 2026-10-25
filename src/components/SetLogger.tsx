import { useEffect, useMemo, useRef, useState } from 'react'
import { newId, patchRow, putRow } from '../db/repo'
import type { Exercise, Session, SessionExercise, SetLog } from '../db/types'
import { formatDuration, lastPerformance } from '../domain/stats'
import { useExerciseLogs } from '../hooks/data'
import { parseNum } from './Fields'
import { Icon } from './Icon'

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

function firstNumber(s: string | null): number | null {
  const m = s?.match(/\d+/)
  return m ? Number(m[0]) : null
}

export function SetTable({
  session,
  item,
  exercise,
  logs,
  onLogged,
  onStartWork,
}: {
  session: Session
  item: SessionExercise
  exercise: Exercise | undefined
  logs: SetLog[]
  /** Après la validation d'une série (lance le repos pendant la séance). */
  onLogged?: (setIndex: number) => void
  /** Chrono des exercices en durée ; absent hors séance. */
  onStartWork?: (setIndex: number) => void
}) {
  const history = useExerciseLogs(session.owner_id, item.exercise_id) ?? []
  const previous = useMemo(() => lastPerformance(history, session.id), [history, session.id])
  const rows = Math.max(item.sets, ...logs.map((l) => l.set_index + 1))
  const isTime = item.mode === 'time'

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
      <div className="mb-1 grid grid-cols-[2.25rem_1fr_1fr_3rem] gap-2 text-center text-sm text-soft">
        <span className="text-left">Série</span>
        {isTime ? <span className="col-span-2">Durée</span> : (
          <>
            <span>kg</span>
            <span>Reps</span>
          </>
        )}
        <span />
      </div>
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: rows }, (_, i) => (
          <SetRow
            key={i}
            index={i}
            item={item}
            exercise={exercise}
            log={logs.find((l) => l.set_index === i)}
            prevInSession={logs.find((l) => l.set_index === i - 1)}
            previous={previous.find((l) => l.set_index === i) ?? previous.at(-1)}
            onSave={async (values) => {
              unlockAudio()
              await logSet(session, item, i, values, logs)
              onLogged?.(i)
            }}
            onUndo={async (log) => patchRow('set_logs', log.id, { deleted: true })}
            onStartWork={onStartWork ? () => onStartWork(i) : undefined}
          />
        ))}
      </div>
      <button
        className="mt-3 py-2 text-[15px] text-soft"
        onClick={() => patchRow('session_exercises', item.id, { sets: rows + 1 })}
      >
        Ajouter une série
      </button>
    </div>
  )
}

function SetRow({
  index,
  item,
  log,
  prevInSession,
  previous,
  onSave,
  onUndo,
  onStartWork,
}: {
  index: number
  item: SessionExercise
  exercise: Exercise | undefined
  log: SetLog | undefined
  prevInSession: SetLog | undefined
  previous: SetLog | undefined
  onSave: (v: Pick<SetLog, 'reps' | 'load_kg' | 'duration_s'>) => void
  onUndo: (log: SetLog) => void
  onStartWork?: () => void
}) {
  const suggestedLoad = log?.load_kg ?? prevInSession?.load_kg ?? item.target_load_kg ?? previous?.load_kg ?? null
  const suggestedReps = log?.reps ?? firstNumber(item.target_reps) ?? previous?.reps ?? null
  const suggestedDur = log?.duration_s ?? item.target_duration_s ?? previous?.duration_s ?? null
  const fmt = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))
  const [load, setLoad] = useState(fmt(suggestedLoad))
  const [reps, setReps] = useState(fmt(suggestedReps))
  const [dur, setDur] = useState(fmt(suggestedDur))
  const done = !!log

  // Suit la charge de la série précédente tant que l'utilisateur n'a pas touché ce champ.
  const touched = useRef(false)
  useEffect(() => {
    if (!touched.current && !done) setLoad(fmt(suggestedLoad))
  }, [suggestedLoad, done])

  const cls = `h-14 w-full rounded-2xl border px-2 text-center font-display text-[28px] font-semibold outline-none placeholder:text-faint transition ${
    done ? 'glow-green border-[#39ff88]/60 bg-[#39ff88]/[0.08]' : 'border-white/70 bg-white/[0.04] focus:border-white focus:bg-white/[0.1]'
  }`

  return (
    <div className="grid grid-cols-[2.25rem_1fr_1fr_3rem] items-center gap-2" data-testid={`set-${index}`}>
      <span className="font-display text-xl font-medium text-soft">{index + 1}</span>
      {item.mode === 'time' ? (
        <div className="col-span-2 flex gap-2">
          <input aria-label={`Durée série ${index + 1} (s)`} className={cls} inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} onFocus={(e) => e.target.select()} />
          {!done && onStartWork && (
            <button className="btn-ghost h-14 shrink-0 px-4" onClick={onStartWork} aria-label="Lancer le chrono">
              <Icon name="play" className="size-5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      ) : (
        <>
          <input
            aria-label={`Charge série ${index + 1} (kg)`}
            className={cls}
            inputMode="decimal"
            value={load}
            placeholder="–"
            onChange={(e) => {
              touched.current = true
              setLoad(e.target.value)
            }}
            onFocus={(e) => e.target.select()}
            onBlur={() => done && parseNum(load) !== log!.load_kg && onSave({ load_kg: parseNum(load), reps: parseNum(reps), duration_s: null })}
          />
          <input
            aria-label={`Reps série ${index + 1}`}
            className={cls}
            inputMode="numeric"
            value={reps}
            placeholder="–"
            onChange={(e) => setReps(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={() => done && parseNum(reps) !== log!.reps && onSave({ load_kg: parseNum(load), reps: parseNum(reps), duration_s: null })}
          />
        </>
      )}
      <button
        aria-label={done ? `Annuler la série ${index + 1}` : `Valider la série ${index + 1}`}
        onClick={() =>
          done
            ? onUndo(log!)
            : onSave(
                item.mode === 'time'
                  ? { duration_s: parseNum(dur), reps: null, load_kg: null }
                  : { load_kg: parseNum(load), reps: parseNum(reps), duration_s: null },
              )
        }
        className={`flex size-12 items-center justify-center rounded-full transition ${done ? 'neon-green' : 'neon-white text-ink'}`}
      >
        <Icon name="check" className="size-6" strokeWidth={2.25} />
      </button>
    </div>
  )
}

