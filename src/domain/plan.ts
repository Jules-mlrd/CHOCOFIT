import type { PlannedSet, SessionExercise } from '../db/types'
import { formatDuration } from './stats'

export function firstNumber(s: string | null | undefined): number | null {
  const m = s?.match(/\d+([.,]\d+)?/)
  return m ? Number(m[0].replace(',', '.')) : null
}

/** Les séries prévues d'un exercice : celles enregistrées, sinon l'objectif (reps, charge, durée). */
export function planOf(item: SessionExercise): PlannedSet[] {
  const fallback: PlannedSet = {
    reps: item.mode === 'reps' ? firstNumber(item.target_reps) : null,
    load_kg: item.target_load_kg,
    duration_s: item.mode === 'time' ? (item.target_duration_s ?? 30) : null,
  }
  return Array.from({ length: Math.max(1, item.sets) }, (_, i) => ({ ...fallback, ...(item.set_plan?.[i] ?? {}) }))
}

const kg = (n: number) => String(n).replace('.', ',')

/** Résumé lisible : « 4 × 10, 60 kg », « 3 × 8-12, 60 → 70 kg », « 3 × 0:45 ». */
export function planLabel(item: SessionExercise): string {
  const plan = planOf(item)
  const n = plan.length
  if (item.mode === 'time') {
    const durs = [...new Set(plan.map((p) => p.duration_s ?? 0))]
    return `${n} × ${durs.length === 1 ? formatDuration(durs[0]) : `${formatDuration(Math.min(...durs))} → ${formatDuration(Math.max(...durs))}`}`
  }
  const reps = [...new Set(plan.map((p) => p.reps))]
  const repsTxt = item.target_reps && /\D/.test(item.target_reps) && !item.set_plan ? item.target_reps : reps.length === 1 ? String(reps[0] ?? '?') : `${Math.min(...reps.map((r) => r ?? 0))}-${Math.max(...reps.map((r) => r ?? 0))}`
  const loads = plan.map((p) => p.load_kg).filter((l): l is number => l != null)
  const loadTxt = !loads.length ? null : Math.min(...loads) === Math.max(...loads) ? `${kg(loads[0])} kg` : `${kg(Math.min(...loads))} → ${kg(Math.max(...loads))} kg`
  return [`${n} × ${repsTxt}`, loadTxt].filter(Boolean).join(', ')
}
