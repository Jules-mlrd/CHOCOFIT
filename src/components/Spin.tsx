import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { parseNum } from './Fields'

/**
 * Bouton − / + : un appui = un pas ; appui long = ça défile, de plus en plus vite.
 * Le défilement s'arrête dès que le doigt quitte l'écran, quoi qu'il arrive (le bouton
 * capture le doigt, et on écoute aussi la fenêtre) ; par sécurité, jamais plus de 6 s.
 */
function useRepeat(onTick: () => void, onRelease: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const active = useRef(false)
  const count = useRef(0)
  const startedAt = useRef(0)
  const tick = useRef(onTick)
  tick.current = onTick
  const release = useRef(onRelease)
  release.current = onRelease

  const stopRef = useRef<() => void>(() => {})
  stopRef.current = () => {
    if (!active.current) return
    active.current = false
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    for (const ev of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur'] as const) window.removeEventListener(ev, stopAll)
    document.removeEventListener('visibilitychange', stopAll)
    release.current()
  }
  // Référence stable pour pouvoir retirer les écouteurs
  const stopAll = useRef(() => stopRef.current()).current

  useEffect(() => () => stopRef.current(), [])

  const loop = () => {
    if (!active.current) return
    if (Date.now() - startedAt.current > 6000) return stopRef.current()
    count.current++
    tick.current()
    timer.current = setTimeout(loop, count.current > 12 ? 45 : 95)
  }
  return {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault()
      if (active.current) return
      active.current = true
      startedAt.current = Date.now()
      count.current = 0
      tick.current()
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* capture non disponible */
      }
      for (const ev of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur'] as const) window.addEventListener(ev, stopAll)
      document.addEventListener('visibilitychange', stopAll)
      timer.current = setTimeout(loop, 380)
    },
    onPointerUp: stopAll,
    onPointerCancel: stopAll,
    onLostPointerCapture: stopAll,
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
      // Jamais l'attribut `disabled` : un bouton désactivé pendant l'appui ne reçoit plus le « lâcher »
      aria-disabled={disabled || undefined}
      data-off={disabled || undefined}
      {...handlers}
      // Clavier / lecteur d'écran : un clic = un pas
      onClick={(e) => {
        if (e.detail === 0) {
          onTick()
          onRelease()
        }
      }}
      className="flex h-full w-6 shrink-0 touch-manipulation items-center justify-center text-[19px] leading-none text-soft select-none [-webkit-touch-callout:none] active:text-ink data-off:opacity-30"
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
  // Pendant la saisie ou un appui sur − / +, une mise à jour venue de la base (enregistrement
  // en cours) n'écrase pas la valeur affichée.
  const editing = useRef(false)
  const pressing = useRef(false)
  useEffect(() => {
    if (editing.current || pressing.current) return
    live.current = value
    setText(fmtNum(value))
  }, [value])

  const bump = (dir: -1 | 1) => {
    pressing.current = true
    // Case vide : on part de la valeur grisée (la dernière fois), sinon d'un pas.
    const base = live.current ?? placeholder
    let next: number
    if (base == null) next = dir > 0 ? min + step : min
    else {
      // Retombe sur la grille des pas (10,76 → 12,5 ou 10), puis avance d'un pas
      const k = base / step
      const onGrid = Math.abs(k - Math.round(k)) < 1e-6
      next = onGrid ? base + dir * step : (dir > 0 ? Math.ceil(k) : Math.floor(k)) * step
    }
    next = Math.min(max, Math.max(min, Math.round(next * 100) / 100))
    live.current = next
    setText(fmtNum(next))
  }
  const commit = () => {
    if (live.current !== value) onCommit(live.current)
  }
  const release = () => {
    pressing.current = false
    commit()
  }

  return (
    <div
      className={`flex items-center rounded-2xl border transition ${size === 'sm' ? 'h-10' : 'h-12'} ${
        done ? 'border-[#39ff88]/60 bg-[#39ff88]/[0.08]' : 'border-white/60 bg-white/[0.04] focus-within:border-white'
      }`}
    >
      <StepButton dir={-1} label={`${label} moins`} onTick={() => bump(-1)} onRelease={release} disabled={(live.current ?? placeholder ?? min) <= min} />
      <input
        aria-label={label}
        className={`h-full w-full min-w-0 bg-transparent px-0 text-center font-display font-semibold outline-none placeholder:text-faint ${
          size === 'sm' || (text || (placeholder != null ? fmtNum(placeholder) : '')).length > 3 ? 'text-[15px]' : 'text-[18px]'
        } ${done ? 'glow-green' : ''}`}
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={text}
        placeholder={placeholder != null ? fmtNum(placeholder) : '–'}
        onChange={(e) => {
          // Chiffres et une virgule seulement, 2 décimales au plus
          const clean = e.target.value.replace(/[^\d,.]/g, '').replace('.', ',').replace(/,(?=.*,)/g, '').replace(/(,\d{2})\d+$/, '$1')
          setText(clean)
          live.current = parseNum(clean)
        }}
        enterKeyHint="done"
        onFocus={(e) => {
          editing.current = true
          e.target.select()
        }}
        onBlur={() => {
          editing.current = false
          commit()
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <StepButton dir={1} label={`${label} plus`} onTick={() => bump(1)} onRelease={release} />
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
