import { format, parseISO, startOfWeek } from 'date-fns'
import type { SetLog } from '../db/types'

/** 1RM estimé (formule d'Epley). */
export function epley1RM(load: number | null, reps: number | null): number {
  if (!load || !reps || reps <= 0) return 0
  if (reps === 1) return load
  return Math.round(load * (1 + reps / 30) * 10) / 10
}

export function setVolume(s: Pick<SetLog, 'load_kg' | 'reps'>): number {
  return (s.load_kg ?? 0) * (s.reps ?? 0)
}

export function totalVolume(logs: Pick<SetLog, 'load_kg' | 'reps'>[]): number {
  return Math.round(logs.reduce((acc, s) => acc + setVolume(s), 0))
}

export interface ExercisePoint {
  date: string
  maxLoad: number
  best1RM: number
  volume: number
  bestReps: number
}

/** Une valeur par jour d'entraînement pour un exercice (pour les courbes). */
export function exerciseHistory(logs: SetLog[]): ExercisePoint[] {
  const byDay = new Map<string, SetLog[]>()
  for (const l of logs) {
    if (l.deleted) continue
    const day = l.done_at.slice(0, 10)
    byDay.set(day, [...(byDay.get(day) ?? []), l])
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, sets]) => ({
      date,
      maxLoad: Math.max(0, ...sets.map((s) => s.load_kg ?? 0)),
      best1RM: Math.max(0, ...sets.map((s) => epley1RM(s.load_kg, s.reps))),
      volume: totalVolume(sets),
      bestReps: Math.max(0, ...sets.map((s) => s.reps ?? 0)),
    }))
}

export interface Records {
  maxLoad: { value: number; date: string } | null
  best1RM: { value: number; date: string } | null
  maxReps: { value: number; date: string } | null
  maxDuration: { value: number; date: string } | null
}

export function personalRecords(logs: SetLog[]): Records {
  const rec: Records = { maxLoad: null, best1RM: null, maxReps: null, maxDuration: null }
  const better = (cur: { value: number } | null, v: number) => v > 0 && (!cur || v > cur.value)
  for (const l of logs) {
    if (l.deleted) continue
    const date = l.done_at.slice(0, 10)
    const load = l.load_kg ?? 0
    const e = epley1RM(l.load_kg, l.reps)
    if (better(rec.maxLoad, load)) rec.maxLoad = { value: load, date }
    if (better(rec.best1RM, e)) rec.best1RM = { value: e, date }
    if (better(rec.maxReps, l.reps ?? 0)) rec.maxReps = { value: l.reps ?? 0, date }
    if (better(rec.maxDuration, l.duration_s ?? 0)) rec.maxDuration = { value: l.duration_s ?? 0, date }
  }
  return rec
}

/** Volume (kg × reps) et nombre de séries par semaine (semaine commençant le lundi). */
export function weeklyVolume(logs: SetLog[]): { week: string; volume: number; sets: number }[] {
  const byWeek = new Map<string, { volume: number; sets: number }>()
  for (const l of logs) {
    if (l.deleted) continue
    const week = format(startOfWeek(parseISO(l.done_at), { weekStartsOn: 1 }), 'yyyy-MM-dd')
    const cur = byWeek.get(week) ?? { volume: 0, sets: 0 }
    cur.volume += setVolume(l)
    cur.sets += 1
    byWeek.set(week, cur)
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, v]) => ({ week, volume: Math.round(v.volume), sets: v.sets }))
}

/** Dernières séries réalisées sur un exercice (pour pré-remplir la séance suivante). */
export function lastPerformance(logs: SetLog[], excludeSessionId?: string): SetLog[] {
  const valid = logs.filter((l) => !l.deleted && l.session_id !== excludeSessionId)
  if (!valid.length) return []
  const lastSession = valid.reduce((a, b) => (a.done_at > b.done_at ? a : b)).session_id
  return valid.filter((l) => l.session_id === lastSession).sort((a, b) => a.set_index - b.set_index)
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return m ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`
}
