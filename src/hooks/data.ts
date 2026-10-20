import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, Program, Session, SessionExercise, SetLog } from '../db/types'

const alive = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted)

export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(async () => alive(await db.exercises.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'fr')))
}

export function useExerciseMap(): Map<string, Exercise> {
  return (
    useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e])), [], new Map<string, Exercise>()) ??
    new Map()
  )
}

export function useExercise(id: string | undefined): Exercise | undefined | null {
  return useLiveQuery(async () => (id ? ((await db.exercises.get(id)) ?? null) : null), [id])
}

export function useSessionsBetween(ownerId: string, from: string, to: string): Session[] | undefined {
  return useLiveQuery(
    async () =>
      alive(
        await db.sessions
          .where('[owner_id+scheduled_date]')
          .between([ownerId, from], [ownerId, to], true, true)
          .toArray(),
      ).sort((a, b) => a.scheduled_date!.localeCompare(b.scheduled_date!) || a.position - b.position),
    [ownerId, from, to],
  )
}

export function useUnscheduledSessions(ownerId: string): Session[] | undefined {
  return useLiveQuery(
    async () => alive(await db.sessions.where('owner_id').equals(ownerId).filter((s) => !s.scheduled_date).toArray()),
    [ownerId],
  )
}

export function useSession(id: string | undefined): Session | undefined | null {
  return useLiveQuery(async () => (id ? ((await db.sessions.get(id)) ?? null) : null), [id])
}

export function useSessionItems(sessionId: string | undefined): SessionExercise[] | undefined {
  return useLiveQuery(
    async () =>
      sessionId
        ? alive(await db.session_exercises.where('session_id').equals(sessionId).toArray()).sort((a, b) => a.position - b.position)
        : [],
    [sessionId],
  )
}

export function useSessionLogs(sessionId: string | undefined): SetLog[] | undefined {
  return useLiveQuery(
    async () => (sessionId ? alive(await db.set_logs.where('session_id').equals(sessionId).toArray()) : []),
    [sessionId],
  )
}

export function useOwnerLogs(ownerId: string): SetLog[] | undefined {
  return useLiveQuery(
    async () => alive(await db.set_logs.where('owner_id').equals(ownerId).toArray()).sort((a, b) => a.done_at.localeCompare(b.done_at)),
    [ownerId],
  )
}

export function useExerciseLogs(ownerId: string, exerciseId: string | undefined): SetLog[] | undefined {
  return useLiveQuery(
    async () =>
      exerciseId
        ? alive(await db.set_logs.where('[owner_id+exercise_id]').equals([ownerId, exerciseId]).toArray()).sort((a, b) =>
            a.done_at.localeCompare(b.done_at),
          )
        : [],
    [ownerId, exerciseId],
  )
}

export function useOwnerSessions(ownerId: string): Session[] | undefined {
  return useLiveQuery(async () => alive(await db.sessions.where('owner_id').equals(ownerId).toArray()), [ownerId])
}

export function usePrograms(ownerId: string): Program[] | undefined {
  return useLiveQuery(
    async () => alive(await db.programs.where('owner_id').equals(ownerId).toArray()).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [ownerId],
  )
}

export function useProgram(id: string | undefined): Program | undefined | null {
  return useLiveQuery(async () => (id ? ((await db.programs.get(id)) ?? null) : null), [id])
}

export function useProgramSessions(programId: string | undefined): Session[] | undefined {
  return useLiveQuery(
    async () =>
      programId
        ? alive(await db.sessions.where('program_id').equals(programId).toArray()).sort((a, b) =>
            (a.scheduled_date ?? '9999').localeCompare(b.scheduled_date ?? '9999'),
          )
        : [],
    [programId],
  )
}
