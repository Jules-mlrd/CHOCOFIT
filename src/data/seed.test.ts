import { afterEach, beforeEach, expect, it } from 'vitest'
import { ChocofitDB, setMeta } from '../db/db'
import { patchRow } from '../db/repo'
import type { Exercise } from '../db/types'
import seed from './exercises.seed.json'
import { SEED_VERSION, ensureSeed } from './seed'

let n = 0
let database: ChocofitDB

beforeEach(async () => {
  database = new ChocofitDB(`seed-${++n}`)
  await database.open()
})
afterEach(() => database.delete())

it('installe toute la bibliothèque au premier lancement', async () => {
  await ensureSeed(database)
  expect(await database.exercises.count()).toBe(seed.length)
})

it('mise à jour : ajoute les nouveaux exercices sans écraser ceux modifiés', async () => {
  // Téléphone avec l'ancienne version : un seul exercice, modifié par l'utilisateur.
  const first = seed[0] as Exercise
  await database.exercises.put(first)
  await patchRow('exercises', first.id, { name: 'Mon nom perso' }, database)
  await setMeta('seed_version', SEED_VERSION - 1, database)

  await ensureSeed(database)
  expect(await database.exercises.count()).toBe(seed.length)
  expect((await database.exercises.get(first.id))!.name).toBe('Mon nom perso')
  expect(await database.exercises.get('Pendulum_Squat')).toBeTruthy()
})
