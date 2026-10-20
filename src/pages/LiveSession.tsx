import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Tablet } from '../components/Tablet'
import { parseNum } from '../components/Fields'
import { Icon } from '../components/Icon'
import { Empty, HeaderGlow } from '../components/Layout'
import { LiquidBackdrop } from '../components/LiquidLazy'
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
    <div className="relative mx-auto flex min-h-full max-w-xl flex-col">
      <div className="ambient" aria-hidden="true" />
      <HeaderGlow className="h-80" />
      <header className="sticky top-0 z-20 border-b border-white/10 bg-black/35 px-4 pb-3 backdrop-blur-xl backdrop-saturate-150 pt-safe">
        <div className="flex min-h-11 items-center gap-2">
          <button className="glass flex size-10 items-center justify-center rounded-full" onClick={() => navigate(`/seance/${session.id}`)} aria-label="Quitter">
            <Icon name="x" strokeWidth={1.75} />
          </button>
          <p className="min-w-0 flex-1 truncate text-center text-[15px] text-soft">
            {session.title}, exercice {idx + 1} sur {items.length}
          </p>
          <SessionClock session={session} />
        </div>
        <div className="mt-2">
          <Tablet
            groups={items.map((it) => ({ total: it.sets, done: logs.filter((l) => l.session_exercise_id === it.id).length }))}
            size={11}
            current={idx}
            label={`${doneSets} séries faites sur ${totalSets}`}
          />
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-6 px-4 pt-2 pb-36">
        {exercise && <ExerciseMedia exercise={exercise} compact />}
        <div>
          <h1 className="chrome-text font-display text-[30px] leading-tight font-semibold">{exercise?.name ?? 'Exercice'}</h1>
          <p className="mt-1 text-soft">
            {targetLabel(item)}
            {item.rest_s ? `, repos ${formatDuration(item.rest_s)}` : ''}
            {item.tempo ? `, tempo ${item.tempo}` : ''}
          </p>
          {item.notes && <p className="mt-2 font-medium text-praline">{item.notes}</p>}
          {exercise?.cue && <p className="mt-2">{exercise.cue}</p>}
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
          <details className="panel py-4">
            <summary className="cursor-pointer section">Comment faire</summary>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-soft">
              {exercise.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </details>
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 px-3 pb-safe">
        <div className="glass-strong mx-auto mb-1 flex max-w-xl gap-2 rounded-full p-1.5">
          <button className="btn-ghost w-12 px-0" disabled={idx === 0} onClick={() => setIdx(idx - 1)} aria-label="Exercice précédent">
            <Icon name="left" strokeWidth={1.75} />
          </button>
          {idx < items.length - 1 ? (
            <button className="btn-ghost flex-1" onClick={() => setIdx(idx + 1)}>
              Exercice suivant
            </button>
          ) : (
            <button className="btn-primary flex-1" onClick={finish}>
              Terminer la séance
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
    <span className="font-display text-lg font-medium text-soft" aria-label="Durée de la séance">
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
              onLogged(i)
            }}
            onUndo={async (log) => patchRow('set_logs', log.id, { deleted: true })}
            onStartWork={() => onStartWork(i)}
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

  const cls = `h-14 w-full rounded-2xl border px-2 text-center font-display text-[28px] font-semibold outline-none placeholder:text-faint transition ${
    done ? 'border-white/25 bg-white/[0.12] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]' : 'border-white/12 bg-white/[0.06] focus:border-white/50 focus:bg-white/[0.1]'
  }`

  return (
    <div className="grid grid-cols-[2.25rem_1fr_1fr_3rem] items-center gap-2" data-testid={`set-${index}`}>
      <span className="font-display text-xl font-medium text-soft">{index + 1}</span>
      {item.mode === 'time' ? (
        <div className="col-span-2 flex gap-2">
          <input aria-label={`Durée série ${index + 1} (s)`} className={cls} inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} onFocus={(e) => e.target.select()} />
          {!done && (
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
        className={`flex size-12 items-center justify-center rounded-full transition ${done ? 'chrome' : 'glass text-soft'}`}
      >
        <Icon name="check" className="size-6" strokeWidth={2.25} />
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
    <div className="fixed inset-0 z-50 isolate flex flex-col items-center justify-center gap-7 bg-black px-6" role="timer" aria-live="polite">
      {/* Chrome liquide plein écran, le compte à rebours flotte dessus dans une lentille de verre */}
      <LiquidBackdrop className="absolute inset-0 -z-10 h-full w-full" speed={isRest ? 0.5 : 1} />
      <div className="absolute inset-0 -z-10 bg-black/50" aria-hidden="true" />
      <p className="glass rounded-full px-4 py-1 text-[15px] font-semibold tracking-wide uppercase">{isRest ? 'Repos' : 'Effort'}</p>
      <div className="glass relative rounded-full p-3">
        <svg width="260" height="260" viewBox="0 0 260 260" className="-rotate-90" aria-hidden="true">
          <defs>
            <linearGradient id="ring-chrome" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.35" stopColor="#9b9ca3" />
              <stop offset="0.55" stopColor="#f7f7f9" />
              <stop offset="1" stopColor="#6e6f76" />
            </linearGradient>
          </defs>
          <circle cx="130" cy="130" r={r} stroke="rgba(255,255,255,0.12)" strokeWidth="8" fill="none" />
          <circle
            cx="130"
            cy="130"
            r={r}
            stroke="url(#ring-chrome)"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            style={{ transition: 'stroke-dashoffset 0.2s linear' }}
          />
        </svg>
        <p className="chrome-text absolute inset-0 flex items-center justify-center font-display text-[84px] leading-none font-semibold">
          {left > 0 ? formatDuration(left) : isRest ? 'Go' : 'Fini'}
        </p>
      </div>
      {isRest && next && (
        <p className="glass rounded-full px-4 py-2 text-center text-soft">
          Ensuite <span className="font-semibold text-ink">{next.name}</span>
        </p>
      )}
      <div className="flex gap-3">
        <button className="btn-ghost w-24" onClick={() => onAdjust(-15)}>−15 s</button>
        <button className="btn-ghost w-24" onClick={() => onAdjust(15)}>+15 s</button>
      </div>
      <button className="btn-primary w-full max-w-xs" onClick={onClose}>
        {isRest ? 'Passer le repos' : 'Arrêter'}
      </button>
    </div>
  )
}
