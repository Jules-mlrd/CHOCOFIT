import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { db, type ChocofitDB } from '../db/db'
import { newId, patchRow, putRows } from '../db/repo'
import type { Program, Session, SessionExercise } from '../db/types'

export const toDay = (d: Date) => format(d, 'yyyy-MM-dd')
export const shiftDay = (day: string, days: number) => toDay(addDays(parseISO(day), days))

export async function liveSessionExercises(sessionId: string, database: ChocofitDB = db) {
  return (await database.session_exercises.where('session_id').equals(sessionId).toArray())
    .filter((x) => !x.deleted)
    .sort((a, b) => a.position - b.position)
}

async function nextPosition(ownerId: string, day: string | null, database: ChocofitDB) {
  if (!day) return 0
  const same = await database.sessions.where('[owner_id+scheduled_date]').equals([ownerId, day]).toArray()
  return same.filter((s) => !s.deleted).reduce((m, s) => Math.max(m, s.position + 1), 0)
}

/** Déplace une séance à un autre jour (en fin de journée). */
export async function moveSession(sessionId: string, day: string | null, database: ChocofitDB = db) {
  const s = await database.sessions.get(sessionId)
  if (!s || s.scheduled_date === day) return
  const position = await nextPosition(s.owner_id, day, database)
  await patchRow('sessions', sessionId, { scheduled_date: day, position }, database)
}

interface CopyOptions {
  day: string | null
  ownerId?: string
  programId?: string | null
  title?: string
}

/** Copie une séance et ses exercices (nouvelle séance « prévue », sans les résultats). */
export async function copySession(
  sessionId: string,
  opts: CopyOptions,
  database: ChocofitDB = db,
): Promise<string> {
  const s = await database.sessions.get(sessionId)
  if (!s) throw new Error('Séance introuvable')
  const ownerId = opts.ownerId ?? s.owner_id
  const id = newId()
  const copy: Omit<Session, 'updated_at' | 'deleted' | 'synced_at'> = {
    id,
    owner_id: ownerId,
    program_id: opts.programId !== undefined ? opts.programId : s.program_id,
    title: opts.title ?? s.title,
    scheduled_date: opts.day,
    position: await nextPosition(ownerId, opts.day, database),
    status: 'planned',
    notes: s.notes,
    started_at: null,
    completed_at: null,
  }
  await putRows('sessions', [copy], database)
  const items = await liveSessionExercises(sessionId, database)
  await putRows(
    'session_exercises',
    items.map(({ updated_at: _u, synced_at: _s, deleted: _d, ...x }) => ({
      ...x,
      id: newId(),
      owner_id: ownerId,
      session_id: id,
    })),
    database,
  )
  return id
}

/** Répète une séance chaque semaine pendant `weeks` semaines. */
export async function repeatWeekly(sessionId: string, weeks: number, database: ChocofitDB = db) {
  const s = await database.sessions.get(sessionId)
  if (!s?.scheduled_date) throw new Error('La séance doit avoir une date')
  const ids: string[] = []
  for (let k = 1; k <= weeks; k++) {
    ids.push(await copySession(sessionId, { day: shiftDay(s.scheduled_date, 7 * k) }, database))
  }
  return ids
}

/**
 * Valide une séance (statut « faite »). S'il reste des séries non notées, demande confirmation.
 * Renvoie false si l'utilisateur a renoncé.
 */
export async function validateSession(sessionId: string, database: ChocofitDB = db): Promise<boolean> {
  const s = await database.sessions.get(sessionId)
  if (!s) return false
  const items = await liveSessionExercises(sessionId, database)
  const logs = (await database.set_logs.where('session_id').equals(sessionId).toArray()).filter((l) => !l.deleted)
  const missing = items.reduce((n, it) => n + Math.max(0, it.sets - logs.filter((l) => l.session_exercise_id === it.id).length), 0)
  if (missing > 0 && !confirm(`${missing} série${missing > 1 ? 's' : ''} pas notée${missing > 1 ? 's' : ''}. Valider la séance quand même ?`)) return false
  await patchRow('sessions', sessionId, { status: 'done', completed_at: s.completed_at ?? new Date().toISOString() }, database)
  return true
}

/** Supprime une séance et ses exercices. */
export async function deleteSession(sessionId: string, database: ChocofitDB = db) {
  const items = await liveSessionExercises(sessionId, database)
  for (const x of items) await patchRow('session_exercises', x.id, { deleted: true }, database)
  await patchRow('sessions', sessionId, { deleted: true }, database)
}

/**
 * Copie un programme complet vers un athlète (ou soi-même), en décalant les dates
 * pour qu'il commence à `startDay`.
 */
export async function copyProgram(
  programId: string,
  targetOwnerId: string,
  startDay: string,
  database: ChocofitDB = db,
): Promise<string> {
  const p = await database.programs.get(programId)
  if (!p) throw new Error('Programme introuvable')
  const sessions = (await database.sessions.where('program_id').equals(programId).toArray()).filter((s) => !s.deleted)
  const dated = sessions.filter((s) => s.scheduled_date).map((s) => s.scheduled_date!)
  const origin = p.start_date ?? (dated.length ? dated.sort()[0] : startDay)
  const offset = differenceInCalendarDays(parseISO(startDay), parseISO(origin))
  const id = newId()
  const copy: Omit<Program, 'updated_at' | 'deleted' | 'synced_at'> = {
    id,
    owner_id: targetOwnerId,
    name: p.name,
    start_date: startDay,
    notes: p.notes,
  }
  await putRows('programs', [copy], database)
  for (const s of sessions) {
    await copySession(
      s.id,
      { day: s.scheduled_date ? shiftDay(s.scheduled_date, offset) : null, ownerId: targetOwnerId, programId: id },
      database,
    )
  }
  return id
}

export function blankSessionExercise(
  sessionId: string,
  ownerId: string,
  exercise: { id: string; mode: 'reps' | 'time'; default_rest_s: number | null; default_tempo: string | null },
  position: number,
): Omit<SessionExercise, 'updated_at' | 'deleted' | 'synced_at'> {
  return {
    id: newId(),
    owner_id: ownerId,
    session_id: sessionId,
    exercise_id: exercise.id,
    position,
    sets: 3,
    mode: exercise.mode,
    target_reps: exercise.mode === 'reps' ? '10' : null,
    target_duration_s: exercise.mode === 'time' ? 30 : null,
    target_load_kg: null,
    rest_s: exercise.default_rest_s ?? 90,
    // Tempo laissé vide : l'exemple n'est qu'une indication dans le champ.
    tempo: null,
    notes: null,
    set_plan: null,
  }
}
