import { useEffect, useState } from 'react'
import { Icon } from './Icon'

/** Champ texte qui n'enregistre qu'à la sortie du champ (évite d'écrire à chaque touche). */
export function TextField({
  value,
  onCommit,
  className = 'field',
  placeholder,
  multiline = false,
  ...rest
}: {
  value: string | null
  onCommit: (v: string) => void
  className?: string
  placeholder?: string
  multiline?: boolean
  id?: string
  'aria-label'?: string
}) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  const commit = () => v !== (value ?? '') && onCommit(v)
  return multiline ? (
    <textarea {...rest} className={className} rows={3} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  ) : (
    <input
      {...rest}
      className={className}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

export function parseNum(s: string): number | null {
  const n = Number(s.replace(',', '.').trim())
  return s.trim() === '' || Number.isNaN(n) ? null : n
}

/** Champ numérique (virgule acceptée), enregistré à la sortie du champ. */
export function NumberField({
  value,
  onCommit,
  className = 'field',
  placeholder,
  decimal = true,
  ...rest
}: {
  value: number | null
  onCommit: (v: number | null) => void
  className?: string
  placeholder?: string
  decimal?: boolean
  id?: string
  'aria-label'?: string
}) {
  const [v, setV] = useState(value == null ? '' : String(value).replace('.', ','))
  useEffect(() => setV(value == null ? '' : String(value).replace('.', ',')), [value])
  return (
    <input
      {...rest}
      className={className}
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        const n = parseNum(v)
        if (n !== value) onCommit(n)
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  label: string
}) {
  return (
    <div className="flex items-center rounded-2xl border border-white/12 bg-white/[0.06]">
      <button className="px-3.5 py-2.5 text-soft" onClick={() => onChange(Math.max(min, value - step))} aria-label={`${label} moins`}>
        −
      </button>
      <span className="flex-1 text-center font-semibold tabular-nums" aria-label={label}>
        {value}
      </span>
      <button className="px-3.5 py-2.5 text-soft" onClick={() => onChange(Math.min(max, value + step))} aria-label={`${label} plus`}>
        <Icon name="plus" className="size-4" />
      </button>
    </div>
  )
}
