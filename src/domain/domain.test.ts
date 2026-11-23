import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ChocofitDB } from '../db/db'
import { putRow, putRows } from '../db/repo'
import type { SetLog } from '../db/types'
import { copyProgram, copySession, deleteSession, liveSessionExercises, moveSession, repeatWeekly } from './planning'
import { epley1RM, exerciseHistory, formatDuration, lastPerformance, personalRecords, sessionDuration, weeklyVolume } from './stats'

const A = 'athlete-a'
const B = 'athlete-b'

function log(p: Partial<SetLog>): SetLog {
  return {
    id: crypto.randomUUID(),
    owner_id: A,
    session_id: 's1',
    session_exercise_id: 'se1',
    exercise_id: 'squat',
    set_index: 0,
    reps: 10,
    duration_s: null,
    load_kg: 50,
    rpe: null,
    done_at: '2026-10-20T10:00:00.000Z',
    updated_at: '2026-10-20T10:00:00.000Z',
    deleted: false,
    ...p,
  }
}

describe('calculs', () => {
  it('1RM Epley', () => {
    expect(epley1RM(100, 1)).toBe(100)
    expect(epley1RM(100, 10)).toBe(133.3)
    expect(epley1RM(null, 10)).toBe(0)
    expect(epley1RM(100, 0)).toBe(0)
  })

  it('historique par jour et records', () => {
    const logs = [
      log({ load_kg: 60, reps: 8, done_at: '2026-10-13T10:00:00Z' }),
      log({ load_kg: 70, reps: 5, done_at: '2026-10-20T10:00:00Z' }),
      log({ load_kg: 65, reps: 8, done_at: '2026-10-20T10:05:00Z' }),
      log({ load_kg: 200, reps: 1, done_at: '2026-10-21T10:00:00Z', deleted: true }),
    ]
    const h = exerciseHistory(logs)
    expect(h.map((p) => p.date)).toEqual(['2026-10-13', '2026-10-20'])
    expect(h[1].maxLoad).toBe(70)
    expect(h[1].volume).toBe(70 * 5 + 65 * 8)
    const r = personalRecords(logs)
    expect(r.maxLoad).toEqual({ value: 70, date: '2026-10-20' })
    expect(r.best1RM!.value).toBe(epley1RM(65, 8))
  })

  it('volume par semaine (lundi)', () => {
    const w = weeklyVolume([
      log({ done_at: '2026-10-19T10:00:00Z' }), // lundi
      log({ done_at: '2026-10-25T10:00:00Z' }), // dimanche même semaine
      log({ done_at: '2026-10-26T10:00:00Z' }), // lundi suivant
    ])
    expect(w).toEqual([
      { week: '2026-10-19', volume: 1000, sets: 2 },
      { week: '2026-10-26', volume: 500, sets: 1 },
    ])
  })

  it('dernière performance = dernière séance', () => {
    const logs = [
      log({ session_id: 'old', done_at: '2026-10-01T10:00:00Z', load_kg: 40 }),
      log({ session_id: 'new', set_index: 1, done_at: '2026-10-10T10:01:00Z', load_kg: 47.5 }),
      log({ session_id: 'new', set_index: 0, done_at: '2026-10-10T10:00:00Z', load_kg: 45 }),
    ]
    expect(lastPerformance(logs).map((l) => l.load_kg)).toEqual([45, 47.5])
    expect(lastPerformance(logs, 'new').map((l) => l.load_kg)).toEqual([40])
  })
})

let n = 0
let database: ChocofitDB

beforeEach(async () => {
  database = new ChocofitDB(`planning-${++n}`)
  await database.open()
  await putRow(
    'sessions',
    {
      id: 's1',
      owner_id: A,
      program_id: 'p1',
      title: 'Haut du corps',
      scheduled_date: '2026-10-20',
      position: 0,
      status: 'done',
      notes: null,
      started_at: null,
      completed_at: '2026-10-20T11:00:00Z',
    },
    database,
  )
  await putRows(
    'session_exercises',
    [0, 1].map((i) => ({
      id: `se${i}`,
      owner_id: A,
      session_id: 's1',
      exercise_id: `ex${i}`,
      position: i,
      sets: 3,
      mode: 'reps' as const,
      target_reps: '10',
      target_duration_s: null,
      target_load_kg: 20,
      rest_s: 90,
      tempo: null,
      notes: null,
    })),
    database,
  )
})

afterEach(() => database.delete())

describe('planning', () => {
  it('déplacer une séance', async () => {
    await moveSession('s1', '2026-10-22', database)
    expect((await database.sessions.get('s1'))!.scheduled_date).toBe('2026-10-22')
  })

  it('copier une séance : nouveaux ids, statut prévu, exercices copiés', async () => {
    const id = await copySession('s1', { day: '2026-10-27' }, database)
    const s = (await database.sessions.get(id))!
    expect(s.status).toBe('planned')
    expect(s.completed_at).toBeNull()
    const items = await liveSessionExercises(id, database)
    expect(items.map((x) => x.exercise_id)).toEqual(['ex0', 'ex1'])
    expect(items.every((x) => x.session_id === id && !x.id.startsWith('se'))).toBe(true)
  })

  it('répéter chaque semaine', async () => {
    await repeatWeekly('s1', 3, database)
    const days = (await database.sessions.toArray()).map((s) => s.scheduled_date).sort()
    expect(days).toEqual(['2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10'])
  })

  it('supprimer une séance supprime ses exercices', async () => {
    await deleteSession('s1', database)
    expect((await database.sessions.get('s1'))!.deleted).toBe(true)
    expect(await liveSessionExercises('s1', database)).toEqual([])
  })

  it('copier un programme vers un autre athlète en décalant les dates', async () => {
    await putRow('programs', { id: 'p1', owner_id: A, name: 'Force 4 semaines', start_date: '2026-10-19', notes: null }, database)
    const pid = await copyProgram('p1', B, '2026-11-02', database)
    const sessions = (await database.sessions.where('program_id').equals(pid).toArray())
    expect(sessions).toHaveLength(1)
    expect(sessions[0].owner_id).toBe(B)
    expect(sessions[0].scheduled_date).toBe('2026-11-03')
    const items = await liveSessionExercises(sessions[0].id, database)
    expect(items.every((x) => x.owner_id === B)).toBe(true)
  })
})

describe('durée réelle d’une séance', () => {
  const log = (t: string) => ({ done_at: t })
  it('séance normale : du début à la fin', () => {
    expect(sessionDuration({ started_at: '2026-11-23T19:43:53Z', completed_at: '2026-11-23T20:41:21Z' }, [log('2026-11-23T19:46:06Z'), log('2026-11-23T20:41:15Z')])).toBe(3448)
  })
  it('ouverte 4 jours avant, faite en 15 min : on part de la première série', () => {
    const d = sessionDuration({ started_at: '2026-11-19T07:28:40Z', completed_at: '2026-11-23T19:43:07Z' }, [log('2026-11-23T19:28:06Z'), log('2026-11-23T19:42:58Z')])
    expect(d).toBe(901)
  })
  it('séries notées avant d’ouvrir la séance : on part de la première série', () => {
    expect(sessionDuration({ started_at: '2026-11-05T17:50:09Z', completed_at: '2026-11-05T18:16:38Z' }, [log('2026-11-05T17:43:22Z'), log('2026-11-05T18:16:35Z')])).toBe(1996)
  })
  it('validée longtemps après la dernière série : on s’arrête à la dernière série', () => {
    expect(sessionDuration({ started_at: '2026-11-05T17:00:00Z', completed_at: '2026-11-06T09:00:00Z' }, [log('2026-11-05T17:05:00Z'), log('2026-11-05T17:50:00Z')])).toBe(3000)
  })
  it('sans série notée et sur plusieurs jours : durée inconnue', () => {
    expect(sessionDuration({ started_at: '2026-10-25T17:01:02Z', completed_at: '2026-10-28T21:01:00Z' }, [])).toBeNull()
  })
  it('affiche les heures au-delà de 60 min', () => {
    expect(formatDuration(3448)).toBe('57:28')
    expect(formatDuration(4380)).toBe('1:13:00')
  })
})
