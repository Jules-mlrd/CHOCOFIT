export type Role = 'coach' | 'athlete'
export type Mode = 'reps' | 'time'
export type SessionStatus = 'planned' | 'done' | 'skipped'

/** Champs communs à toutes les lignes synchronisées. */
export interface SyncFields {
  updated_at: string
  deleted: boolean
  synced_at?: string
}

export interface Profile extends SyncFields {
  id: string
  display_name: string
  role: Role
  coach_id: string | null
}

export interface Exercise extends SyncFields {
  id: string
  name: string
  category: string
  muscles: string[]
  secondary_muscles: string[]
  equipment: string | null
  /** Poste de la salle (machine ou zone) où se fait l'exercice. */
  station: string | null
  level: string | null
  cue: string | null
  instructions: string[]
  images: string[]
  video_url: string | null
  youtube_url: string | null
  mode: Mode
  default_rest_s: number | null
  default_tempo: string | null
  created_by: string | null
}

export interface Program extends SyncFields {
  id: string
  owner_id: string
  name: string
  start_date: string | null
  notes: string | null
}

export interface Session extends SyncFields {
  id: string
  owner_id: string
  program_id: string | null
  title: string
  /** Date au format AAAA-MM-JJ, ou null si pas encore planifiée. */
  scheduled_date: string | null
  position: number
  status: SessionStatus
  notes: string | null
  started_at: string | null
  completed_at: string | null
}

export interface SessionExercise extends SyncFields {
  id: string
  owner_id: string
  session_id: string
  exercise_id: string
  position: number
  sets: number
  mode: Mode
  /** Texte libre : « 10 », « 8-12 », « max »… */
  target_reps: string | null
  target_duration_s: number | null
  target_load_kg: number | null
  rest_s: number | null
  tempo: string | null
  notes: string | null
  /** Valeurs prévues série par série, enregistrées dès qu'on les change (null = valeurs d'objectif). */
  set_plan?: PlannedSet[] | null
}

/** Une série prévue : ce qu'on compte faire (la série faite, elle, est un SetLog). */
export interface PlannedSet {
  reps: number | null
  load_kg: number | null
  duration_s: number | null
}

export interface SetLog extends SyncFields {
  id: string
  owner_id: string
  session_id: string
  session_exercise_id: string
  exercise_id: string
  set_index: number
  reps: number | null
  duration_s: number | null
  load_kg: number | null
  rpe: number | null
  done_at: string
}

export interface TableRows {
  profiles: Profile
  exercises: Exercise
  programs: Program
  sessions: Session
  session_exercises: SessionExercise
  set_logs: SetLog
}

export type TableName = keyof TableRows

/** Tables envoyées au serveur par le téléphone (les profils passent par des fonctions dédiées). */
export const PUSH_TABLES = ['exercises', 'programs', 'sessions', 'session_exercises', 'set_logs'] as const
export type PushTable = (typeof PUSH_TABLES)[number]

/** Tables récupérées depuis le serveur. */
export const PULL_TABLES: TableName[] = ['profiles', ...PUSH_TABLES]

export interface OutboxEntry {
  key: string
  table: PushTable
  id: string
  updated_at: string
}

export interface MetaEntry {
  key: string
  value: unknown
}
