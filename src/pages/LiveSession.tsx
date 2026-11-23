import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Tablet } from '../components/Tablet'
import { Icon } from '../components/Icon'
import { Empty, HeaderGlow } from '../components/Layout'
import { LiquidBackdrop } from '../components/LiquidLazy'
import { nowStamp, patchRow } from '../db/repo'
import type { Exercise, Session, SessionExercise, SetLog } from '../db/types'
import { formatDuration, sessionDuration } from '../domain/stats'
import { useExerciseMap, useSession, useSessionItems, useSessionLogs } from '../hooks/data'
import { getAudio, logSet, SetTable, unlockAudio } from '../components/SetLogger'
import { planLabel } from '../domain/plan'

// --- Son et vibration -------------------------------------------------------
function beep(times = 3) {
  navigator.vibrate?.([200, 100, 200])
  const audio = getAudio()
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

  // Démarre le chrono de la séance à l'ouverture. Une séance ouverte il y a longtemps (la veille,
  // par exemple) sans rien noté depuis repart de zéro, sinon le chrono compterait des jours.
  useEffect(() => {
    if (!session || !logs || session.status === 'done') return
    const SIX_HOURS = 6 * 3600 * 1000
    const lastActivity = Math.max(session.started_at ? Date.parse(session.started_at) : 0, ...logs.map((l) => Date.parse(l.done_at)))
    if (!session.started_at || Date.now() - lastActivity > SIX_HOURS) {
      void patchRow('sessions', session.id, { started_at: nowStamp() })
    }
  }, [session, logs])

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
    if (doneSets < totalSets && !confirm(`${totalSets - doneSets} série(s) pas notée(s). Valider la séance quand même ?`)) return
    await patchRow('sessions', session!.id, { status: 'done', completed_at: nowStamp() })
    navigate(`/seance/${session!.id}`, { replace: true })
  }

  return (
    <div className="relative mx-auto flex min-h-full max-w-xl flex-col">
      <div className="ambient" aria-hidden="true" />
      <HeaderGlow className="h-80" />
      <header className="relative z-20 px-4 pb-3 pt-safe">
        <div className="flex min-h-11 items-center gap-2">
          <button className="glass flex size-10 items-center justify-center rounded-full" onClick={() => navigate(`/seance/${session.id}`)} aria-label="Quitter">
            <Icon name="x" strokeWidth={1.75} />
          </button>
          <p className="min-w-0 flex-1 truncate text-center text-[15px] text-soft">
            {session.title}, exercice {idx + 1} sur {items.length}
          </p>
          <SessionClock session={session} logs={logs} />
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
            {planLabel(item)}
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
            <>
              <button className="btn-ghost flex-1" onClick={() => setIdx(idx + 1)}>
                Exercice suivant
              </button>
              {/* Valider à tout moment, sans aller jusqu'au dernier exercice */}
              <button className="btn neon-green w-12 px-0" onClick={finish} aria-label="Valider la séance">
                <Icon name="check" strokeWidth={2.5} />
              </button>
            </>
          ) : (
            <button className="btn neon-green flex-1" onClick={finish}>
              <Icon name="check" className="size-5" strokeWidth={2.5} /> Valider la séance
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

function SessionClock({ session, logs }: { session: Session; logs: SetLog[] }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!session.started_at) return null
  // Séance faite : sa durée réelle ; en cours : le temps écoulé depuis le début
  const secs = session.completed_at ? sessionDuration(session, logs) : (now - Date.parse(session.started_at)) / 1000
  if (secs == null || secs < 0 || secs > 6 * 3600) return null
  return (
    <span className="font-display text-lg font-medium text-soft" aria-label="Durée de la séance">
      {formatDuration(secs)}
    </span>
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
