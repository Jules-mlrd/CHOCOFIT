import Dexie, { type EntityTable } from 'dexie'
import type {
  Exercise,
  MetaEntry,
  OutboxEntry,
  Profile,
  Program,
  Session,
  SessionExercise,
  SetLog,
} from './types'

export class ChocofitDB extends Dexie {
  profiles!: EntityTable<Profile, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  programs!: EntityTable<Program, 'id'>
  sessions!: EntityTable<Session, 'id'>
  session_exercises!: EntityTable<SessionExercise, 'id'>
  set_logs!: EntityTable<SetLog, 'id'>
  outbox!: EntityTable<OutboxEntry, 'key'>
  meta!: EntityTable<MetaEntry, 'key'>

  constructor(name = 'chocofit') {
    super(name)
    this.version(1).stores({
      profiles: 'id, coach_id',
      exercises: 'id, name',
      programs: 'id, owner_id',
      sessions: 'id, owner_id, program_id, scheduled_date, [owner_id+scheduled_date]',
      session_exercises: 'id, session_id, owner_id, exercise_id',
      set_logs: 'id, session_id, session_exercise_id, owner_id, exercise_id, [owner_id+exercise_id]',
      outbox: 'key, table',
      meta: 'key',
    })
  }
}

export const db = new ChocofitDB()

export async function getMeta<T>(key: string, database: ChocofitDB = db): Promise<T | undefined> {
  return (await database.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown, database: ChocofitDB = db): Promise<void> {
  await database.meta.put({ key, value })
}
