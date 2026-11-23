import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { parseNum } from './Fields'

/**
 * Bouton − / + : un appui = un pas ; appui long = ça défile, de plus en plus vite.
 * `onTick` reçoit le pas à appliquer ; `onRelease` est appelé quand on lâche.
 */
function useRepeat(onTick: () => void, onRelease: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const count = useRef(0)
  const tick = useRef(onTick)
  tick.current = onTick
  const stop = () => {
    if (timer.current) clearTimeout(timer.current)
    if (timer.current !== null) onRelease()
    timer.current = null
  }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  const loop = () => {
    count.current++
    tick.current()
    timer.current = setTimeout(loop, count.current > 12 ? 45 : 95)
  }
  return {
    onPointerDown: (e: PointerEvent) => {
      e.preventDefault()
      count.current = 0
      tick.current()
      timer.current = setTimeout(loop, 380)
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  }
}

const fmtNum = (n: number | null) => (n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','))

function StepButton({ dir, label, onTick, onRelease, disabled }: { dir: -1 | 1; label: string; onTick: () => void; onRelease: () => void; disabled?: boolean }) {
  const handlers = useRepeat(onTick, onRelease)
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      {...handlers}
      // Clavier / lecteur d'écran : un clic = un pas
      onClick={(e) => {
        if (e.detail === 0) {
          onTick()
          onRelease()
        }
      }}
      className="flex h-full w-6 shrink-0 touch-manipulation items-center justify-center text-[19px] leading-none text-soft select-none [-webkit-touch-callout:none] active:text-ink disabled:opacity-30"
    >
      {dir < 0 ? '−' : '+'}
    </button>
  )
}

/** Champ numérique avec − / + (appui long pour aller vite) ; on peut aussi taper la valeur. */
export function NumberSpin({
  value,
  onCommit,
  step = 1,
  min = 0,
  max = 9999,
  label,
  placeholder,
  decimal = false,
  done = false,
  size = 'md',
}: {
  value: number | null
  onCommit: (v: number | null) => void
  step?: number
  min?: number
  max?: number
  label: string
  /** Valeur grisée affichée quand le champ est vide (ex. charge de la dernière fois) ; sert de départ au + / −. */
  placeholder?: number | null
  decimal?: boolean
  done?: boolean
  size?: 'md' | 'sm'
}) {
  const [text, setText] = useState(fmtNum(value))
  const live = useRef(value)
  useEffect(() => {
    live.current = value
    setText(fmtNum(value))
  }, [value])

  const bump = (dir: -1 | 1) => {
    const base = live.current ?? placeholder ?? (dir > 0 ? min - step : min + step)
    const next = Math.min(max, Math.max(min, Math.round((base + dir * step) * 100) / 100))
    live.current = next
    setText(fmtNum(next))
  }
  const commit = () => {
    if (live.current !== value) onCommit(live.current)
  }

  return (
    <div
      className={`flex items-center rounded-2xl border transition ${size === 'sm' ? 'h-10' : 'h-12'} ${
        done ? 'border-[#39ff88]/60 bg-[#39ff88]/[0.08]' : 'border-white/60 bg-white/[0.04] focus-within:border-white'
      }`}
    >
      <StepButton dir={-1} label={`${label} moins`} onTick={() => bump(-1)} onRelease={commit} disabled={(live.current ?? placeholder ?? min) <= min} />
      <input
        aria-label={label}
        className={`h-full w-full min-w-0 bg-transparent px-0 text-center font-display font-semibold outline-none placeholder:text-faint ${
          size === 'sm' || (text || (placeholder != null ? fmtNum(placeholder) : '')).length > 3 ? 'text-[15px]' : 'text-[18px]'
        } ${done ? 'glow-green' : ''}`}
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={text}
        placeholder={placeholder != null ? fmtNum(placeholder) : '–'}
        onChange={(e) => {
          setText(e.target.value)
          live.current = parseNum(e.target.value)
        }}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <StepButton dir={1} label={`${label} plus`} onTick={() => bump(1)} onRelease={commit} />
    </div>
  )
}

/**
 * Durée en deux colonnes, minutes et secondes, chacune avec − / +.
 * Les secondes passent à la minute suivante à 60 (et reviennent à 55 en dessous de 0).
 */
export function DurationSpin({
  value,
  onCommit,
  label,
  secStep = 5,
  done = false,
  size = 'md',
}: {
  value: number | null
  onCommit: (seconds: number) => void
  label: string
  secStep?: number
  done?: boolean
  size?: 'md' | 'sm'
}) {
  const total = Math.max(0, value ?? 0)
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <div className="relative">
        <NumberSpin
          label={`${label} minutes`}
          value={Math.floor(total / 60)}
          min={0}
          max={180}
          done={done}
          size={size}
          onCommit={(m) => onCommit((m ?? 0) * 60 + (total % 60))}
        />
        <span className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded bg-black px-1 text-[10px] text-faint">min</span>
      </div>
      <div className="relative">
        <SecondsSpin total={total} step={secStep} label={label} done={done} size={size} onCommit={onCommit} />
        <span className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded bg-black px-1 text-[10px] text-faint">s</span>
      </div>
    </div>
  )
}

/** Colonne des secondes : un pas qui dépasse 59 ajoute une minute. */
function SecondsSpin({ total, step, label, done, size, onCommit }: { total: number; step: number; label: string; done: boolean; size: 'md' | 'sm'; onCommit: (s: number) => void }) {
  const [t, setT] = useState(total)
  const live = useRef(total)
  useEffect(() => {
    live.current = total
    setT(total)
  }, [total])
  const bump = (dir: -1 | 1) => {
    live.current = Math.max(0, live.current + dir * step)
    setT(live.current)
  }
  const commit = () => live.current !== total && onCommit(live.current)
  const sec = t % 60
  return (
    <div
      className={`flex items-center rounded-2xl border transition ${size === 'sm' ? 'h-10' : 'h-12'} ${
        done ? 'border-[#39ff88]/60 bg-[#39ff88]/[0.08]' : 'border-white/60 bg-white/[0.04] focus-within:border-white'
      }`}
    >
      <StepButton dir={-1} label={`${label} secondes moins`} onTick={() => bump(-1)} onRelease={commit} disabled={t <= 0} />
      <input
        aria-label={`${label} secondes`}
        className={`h-full w-full min-w-0 bg-transparent text-center font-display font-semibold outline-none ${size === 'sm' ? 'text-[16px]' : 'text-[19px]'} ${done ? 'glow-green' : ''}`}
        inputMode="numeric"
        value={String(sec).padStart(2, '0')}
        onChange={(e) => {
          const s = Math.min(59, Math.max(0, Number(e.target.value.replace(/\D/g, '').slice(-2)) || 0))
          live.current = Math.floor(live.current / 60) * 60 + s
          setT(live.current)
        }}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <StepButton dir={1} label={`${label} secondes plus`} onTick={() => bump(1)} onRelease={commit} />
    </div>
  )
}
