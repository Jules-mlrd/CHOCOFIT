import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { parseNum } from '../components/Fields'
import { Icon } from '../components/Icon'
import { Empty } from '../components/Layout'
import { newId, nowStamp, patchRow, putRow } from '../db/repo'
import type { Exercise, Session, SessionExercise, SetLog } from '../db/types'
import { formatDuration, lastPerformance } from '../domain/stats'
import { useExerciseLogs, useExerciseMap, useSession, useSessionItems, useSessionLogs } from '../hooks/data'
import { targetLabel } from './SessionEditor'

// --- Son et vibration -------------------------------------------------------
let audio: AudioContext | null = null
/** À appeler pendant un geste de l'utilisateur : iOS n'autorise le son qu'après un tap. */
function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    /* pas de son disponible */
  }
}
function beep(times = 3) {
  navigator.vibrate?.([200, 100, 200])
  if (!audio) return
  for (let i = 0; i < times; i++) {
    const o = audio.createOscillator()
    const g = audio.createGain()
    const t = audio.currentTime + i * 0.25
    o.frequency.value = i === times - 1 ? 1320 : 880
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
    o.connect(g).connect(audio.destination)
    o.start(t)
    o.stop(t + 0.2)
  }
}

/** Garde l'écran allumé pendant la séance (iOS 16.4+). */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null
      } catch {
        /* refusé ou non supporté */
      }
    }
    const onVis = () => document.visibilityState === 'visible' && request()
    request()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      void lock?.release()
    }
  }, [])
}

/** Compte à rebours basé sur l'heure de fin (reste juste même si l'écran s'est éteint). */
function useCountdown(endAt: number | null, onDone: () => void) {
  const [now, setNow] = useState(Date.now())
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (!endAt) return
    let fired = false
    const t = setInterval(() => {
      const n = Date.now()
      setNow(n)
      if (!fired && n >= endAt) {
        fired = true
        done.current()
      }
    }, 200)
    return () => clearInterval(t)
  }, [endAt])
  return endAt ? Math.max(0, Math.ceil((endAt - now) / 1000)) : 0
}

type Timer = { kind: 'rest' | 'work'; endAt: number; total: number; item?: SessionExercise; setIndex?: number }

export function LiveSession() {
  const { id } = useParams()
  const navigate = useNavigate()
  const session = useSession(id)
  const items = useSessionItems(id)
  const logs = useSessionLogs(id)
  const exercises = useExerciseMap()
  const [idx, setIdx] = useState<number | null>(null)
  const [timer, setTimer] = useState<Timer | null>(null)
  useWakeLock()

  // Démarre le chrono de la séance à l'ouverture.
  useEffect(() => {
    if (session && !session.started_at && session.status !== 'done') {
      void patchRow('sessions', session.id, { started_at: nowStamp() })
    }
  }, [session])

  // Reprend au premier exercice pas encore terminé.
  useEffect(() => {
    if (idx !== null || !items || !logs) return
    const first = items.findIndex((it) => logs.filter((l) => l.session_exercise_id === it.id).length < it.sets)
    setIdx(first === -1 ? 0 : first)
  }, [items, logs, idx])

  if (session === null) return <Empty icon="calendar" title="Séance introuvable" />
  if (!session || !items || !logs || idx === null) return null
  if (!items.length) return <Empty icon="dumbbell" title="Aucun exercice dans cette séance" />

  const item = items[Math.min(idx, items.length - 1)]
  const exercise = exercises.get(item.exercise_id)
  const itemLogs = logs.filter((l) => l.session_exercise_id === item.id)
  const doneSets = items.reduce((n, it) => n + Math.min(it.sets, logs.filter((l) => l.session_exercise_id === it.id).length), 0)
  const totalSets = items.reduce((n, it) => n + it.sets, 0)

  function startRest(it: SessionExercise, setIndex: number) {
    const lastSetOfItem = setIndex >= it.sets - 1
    const isLastItem = items!.indexOf(it) === items!.length - 1
    if (lastSetOfItem && isLastItem) return
    const rest = it.rest_s ?? 90
    if (rest > 0) setTimer({ kind: 'rest', endAt: Date.now() + rest * 1000, total: rest })
    if (lastSetOfItem) setIdx(items!.indexOf(it) + 1)
  }

  async function finish() {
    if (doneSets < totalSets && !confirm(`${totalSets - doneSets} série(s) non validée(s). Terminer quand même ?`)) return
    await patchRow('sessions', session!.id, { status: 'done', completed_at: nowStamp() })
    navigate(`/seance/${session!.id}`, { replace: true })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col">
      <header className="sticky top-0 z-20 bg-cocoa-900/95 px-4 pb-2 backdrop-blur pt-safe">
        <div className="flex items-center gap-3">
          <button className="rounded-full bg-cocoa-800 p-2" onClick={() => navigate(`/seance/${session.id}`)} aria-label="Quitter">
            <Icon name="x" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{session.title}</p>
            <p className="text-xs text-muted">
              Exercice {idx + 1}/{items.length} · {doneSets}/{totalSets} séries
            </p>
          </div>
          <SessionClock session={session} />
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-cocoa-800">
          <div className="h-full bg-caramel transition-all" style={{ width: `${(doneSets / Math.max(1, totalSets)) * 100}%` }} />
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-4 pt-2 pb-36">
        {exercise && <ExerciseMedia exercise={exercise} />}
        <div>
          <h1 className="text-2xl font-extrabold">{exercise?.name ?? 'Exercice'}</h1>
          <p className="text-muted">
            {targetLabel(item)}
            {item.rest_s ? ` · repos ${formatDuration(item.rest_s)}` : ''}
            {item.tempo ? ` · tempo ${item.tempo}` : ''}
          </p>
          {item.notes && <p className="mt-1 font-medium text-caramel">{item.notes}</p>}
          {exercise?.cue && <p className="mt-1 text-sm text-muted">💡 {exercise.cue}</p>}
        </div>

        <SetTable
          key={item.id}
          session={session}
          item={item}
          exercise={exercise}
          logs={itemLogs}
          onLogged={(setIndex) => startRest(item, setIndex)}
          onStartWork={(setIndex) => {
            unlockAudio()
            const d = item.target_duration_s ?? 30
            setTimer({ kind: 'work', endAt: Date.now() + d * 1000, total: d, item, setIndex })
          }}
        />

        {exercise && exercise.instructions.length > 0 && (
          <details className="card">
            <summary className="cursor-pointer font-semibold">Comment faire</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
              {exercise.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </details>
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-cocoa-700 bg-cocoa-900/95 px-4 pt-3 backdrop-blur pb-safe">
        <div className="mx-auto flex max-w-xl gap-2">
          <button className="btn-ghost px-4" disabled={idx === 0} onClick={() => setIdx(idx - 1)} aria-label="Exercice précédent">
            <Icon name="left" />
          </button>
          {idx < items.length - 1 ? (
            <button className="btn-ghost flex-1" onClick={() => setIdx(idx + 1)}>
              Exercice suivant <Icon name="right" />
            </button>
          ) : (
            <button className="btn-primary flex-1" onClick={finish}>
              <Icon name="check" /> Terminer la séance
            </button>
          )}
        </div>
      </footer>

      {timer && (
        <TimerOverlay
          timer={timer}
          next={timer.kind === 'rest' ? exercises.get(items[Math.min(idx, items.length - 1)].exercise_id) : undefined}
          onAdjust={(sec) => setTimer({ ...timer, endAt: timer.endAt + sec * 1000, total: Math.max(1, timer.total + sec) })}
          onClose={() => setTimer(null)}
          onDone={async () => {
            beep()
            if (timer.kind === 'work' && timer.item && timer.setIndex != null) {
              const t = timer
              await logSet(session, t.item!, t.setIndex!, { duration_s: t.total, reps: null, load_kg: null }, logs)
              setTimer(null)
              startRest(t.item!, t.setIndex!)
            } else {
              setTimeout(() => setTimer((cur) => (cur === timer ? null : cur)), 1200)
            }
          }}
        />
      )}
    </div>
  )
}

function SessionClock({ session }: { session: Session }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!session.started_at) return null
  const end = session.completed_at ? Date.parse(session.completed_at) : now
  return (
    <span className="chip font-mono tabular-nums">
      <Icon name="clock" className="mr-1 size-3.5" />
      {formatDuration((end - Date.parse(session.started_at)) / 1000)}
    </span>
  )
}

async function logSet(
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

function SetTable({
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
  onLogged: (setIndex: number) => void
  onStartWork: (setIndex: number) => void
}) {
  const history = useExerciseLogs(session.owner_id, item.exercise_id) ?? []
  const previous = useMemo(() => lastPerformance(history, session.id), [history, session.id])
  const rows = Math.max(item.sets, ...logs.map((l) => l.set_index + 1))
  const isTime = item.mode === 'time'

  return (
    <div className="card p-3">
      {previous.length > 0 && (
        <p className="mb-2 text-xs text-muted">
          Dernière fois ({previous[0].done_at.slice(8, 10)}/{previous[0].done_at.slice(5, 7)}) :{' '}
          {previous
            .map((l) => (isTime ? formatDuration(l.duration_s ?? 0) : `${l.reps ?? 0}${l.load_kg != null ? ` × ${String(l.load_kg).replace('.', ',')} kg` : ''}`))
            .join(' · ')}
        </p>
      )}
      <div className="mb-1 grid grid-cols-[2rem_1fr_1fr_3rem] gap-2 px-1 text-[11px] font-semibold uppercase text-muted">
        <span>#</span>
        {isTime ? <span className="col-span-2">Durée</span> : (
          <>
            <span>kg</span>
            <span>Reps</span>
          </>
        )}
        <span />
      </div>
      <div className="flex flex-col gap-2">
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
              onLogged(i)
            }}
            onUndo={async (log) => patchRow('set_logs', log.id, { deleted: true })}
            onStartWork={() => onStartWork(i)}
          />
        ))}
      </div>
      <button
        className="mt-3 w-full rounded-xl py-2 text-sm font-semibold text-caramel"
        onClick={() => patchRow('session_exercises', item.id, { sets: rows + 1 })}
      >
        + Ajouter une série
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
  onStartWork: () => void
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

  const cls = `w-full rounded-lg border px-2 py-2 text-center text-lg font-semibold tabular-nums outline-none ${
    done ? 'border-mint/30 bg-mint/10 text-mint' : 'border-cocoa-600 bg-cocoa-950 focus:border-caramel'
  }`

  return (
    <div className="grid grid-cols-[2rem_1fr_1fr_3rem] items-center gap-2" data-testid={`set-${index}`}>
      <span className="text-center font-bold text-muted">{index + 1}</span>
      {item.mode === 'time' ? (
        <div className="col-span-2 flex gap-2">
          <input aria-label={`Durée série ${index + 1} (s)`} className={cls} inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} onFocus={(e) => e.target.select()} />
          {!done && (
            <button className="btn-ghost shrink-0 px-3" onClick={onStartWork} aria-label="Lancer le chrono">
              <Icon name="play" className="size-4" />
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
        className={`flex h-11 items-center justify-center rounded-xl ${done ? 'bg-mint text-cocoa-950' : 'bg-cocoa-700 text-muted'}`}
      >
        <Icon name="check" className="size-6" strokeWidth={3} />
      </button>
    </div>
  )
}

function TimerOverlay({
  timer,
  next,
  onAdjust,
  onClose,
  onDone,
}: {
  timer: Timer
  next?: Exercise
  onAdjust: (sec: number) => void
  onClose: () => void
  onDone: () => void
}) {
  const left = useCountdown(timer.endAt, onDone)
  const pct = Math.min(1, left / timer.total)
  const r = 110
  const c = 2 * Math.PI * r
  const isRest = timer.kind === 'rest'
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-cocoa-950/95 px-6 backdrop-blur" role="timer" aria-live="polite">
      <p className="text-sm font-semibold uppercase tracking-widest text-muted">{isRest ? 'Repos' : 'Effort'}</p>
      <div className="relative">
        <svg width="260" height="260" viewBox="0 0 260 260" className="-rotate-90">
          <circle cx="130" cy="130" r={r} stroke="var(--color-cocoa-700)" strokeWidth="14" fill="none" />
          <circle
            cx="130"
            cy="130"
            r={r}
            stroke={isRest ? 'var(--color-caramel)' : 'var(--color-mint)'}
            strokeWidth="14"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            style={{ transition: 'stroke-dashoffset 0.2s linear' }}
          />
        </svg>
        <p className="absolute inset-0 flex items-center justify-center font-mono text-6xl font-bold tabular-nums">
          {left > 0 ? formatDuration(left) : isRest ? 'Go !' : 'Fini !'}
        </p>
      </div>
      {isRest && next && <p className="text-center text-muted">Ensuite : <span className="font-semibold text-cream">{next.name}</span></p>}
      <div className="flex gap-3">
        <button className="btn-ghost w-20" onClick={() => onAdjust(-15)}>−15 s</button>
        <button className="btn-ghost w-20" onClick={() => onAdjust(15)}>+15 s</button>
      </div>
      <button className="btn-primary w-full max-w-xs" onClick={onClose}>
        {isRest ? 'Passer le repos' : 'Arrêter'}
      </button>
    </div>
  )
}
