import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ChocofitDB } from '../db/db'
import { patchRow, putRow, removeRow } from '../db/repo'
import type { Session } from '../db/types'
import { fakeRemote } from '../test/fakeRemote'
import { pull, push, syncOnce } from './sync'

let n = 0
let phone: ChocofitDB
let tablet: ChocofitDB

const OWNER = 'aaaaaaaa-0000-0000-0000-000000000001'

function session(id: string, title: string): Omit<Session, 'updated_at' | 'deleted' | 'synced_at'> {
  return {
    id,
    owner_id: OWNER,
    program_id: null,
    title,
    scheduled_date: '2026-10-20',
    position: 0,
    status: 'planned',
    notes: null,
    started_at: null,
    completed_at: null,
  }
}

beforeEach(async () => {
  n++
  phone = new ChocofitDB(`phone-${n}`)
  tablet = new ChocofitDB(`tablet-${n}`)
  await phone.open()
  await tablet.open()
})

afterEach(async () => {
  await phone.delete()
  await tablet.delete()
})

describe('synchro', () => {
  it('envoie les modifs locales puis vide la file', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'Jambes'), phone)
    expect(await phone.outbox.count()).toBe(1)
    expect(await push(phone, remote)).toBe(1)
    expect(await phone.outbox.count()).toBe(0)
    expect(remote.tables.get('sessions')!.get('s1')!.title).toBe('Jambes')
  })

  it('un autre appareil récupère les modifs', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'Jambes'), phone)
    await syncOnce(phone, remote)
    await syncOnce(tablet, remote)
    expect((await tablet.sessions.get('s1'))!.title).toBe('Jambes')
  })

  it('travail hors-ligne puis synchro : rien ne se perd', async () => {
    const remote = fakeRemote()
    // hors-ligne : plusieurs modifs, aucun envoi
    await putRow('sessions', session('s1', 'Pecs'), phone)
    await patchRow('sessions', 's1', { title: 'Pecs + triceps' }, phone)
    await putRow('sessions', session('s2', 'Dos'), phone)
    expect(await phone.outbox.count()).toBe(2)
    // retour du réseau
    await syncOnce(phone, remote)
    await syncOnce(tablet, remote)
    expect((await tablet.sessions.get('s1'))!.title).toBe('Pecs + triceps')
    expect(await tablet.sessions.count()).toBe(2)
  })

  it('conflit : la modification la plus récente gagne, dans les deux sens', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'Original'), phone)
    await syncOnce(phone, remote)
    await syncOnce(tablet, remote)

    // Les deux modifient hors-ligne ; la tablette en dernier.
    await patchRow('sessions', 's1', { title: 'Version téléphone' }, phone)
    await new Promise((r) => setTimeout(r, 5))
    await patchRow('sessions', 's1', { title: 'Version tablette' }, tablet)

    // La tablette synchronise d'abord, puis le téléphone (dont la modif est plus ancienne).
    await syncOnce(tablet, remote)
    await syncOnce(phone, remote)
    expect((await phone.sessions.get('s1'))!.title).toBe('Version tablette')
    expect(remote.tables.get('sessions')!.get('s1')!.title).toBe('Version tablette')
    expect(await phone.outbox.count()).toBe(0)
  })

  it('une modif locale plus récente n\'est pas écrasée par une réception', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'A'), phone)
    await syncOnce(phone, remote)
    await syncOnce(tablet, remote)
    await patchRow('sessions', 's1', { title: 'Tablette' }, tablet)
    await syncOnce(tablet, remote)
    await new Promise((r) => setTimeout(r, 5))
    await patchRow('sessions', 's1', { title: 'Téléphone plus récent' }, phone)
    // réception seule, avant l'envoi
    await pull(phone, remote)
    expect((await phone.sessions.get('s1'))!.title).toBe('Téléphone plus récent')
    expect(await phone.outbox.count()).toBe(1)
    await syncOnce(phone, remote)
    expect(remote.tables.get('sessions')!.get('s1')!.title).toBe('Téléphone plus récent')
  })

  it('les suppressions se propagent', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'A supprimer'), phone)
    await syncOnce(phone, remote)
    await syncOnce(tablet, remote)
    await removeRow('sessions', 's1', tablet)
    await syncOnce(tablet, remote)
    await syncOnce(phone, remote)
    expect((await phone.sessions.get('s1'))!.deleted).toBe(true)
  })

  it('une modif faite pendant un envoi reste dans la file', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'v1'), phone)
    const original = remote.upsert
    remote.upsert = async (table, rows) => {
      await patchRow('sessions', 's1', { title: 'v2 pendant envoi' }, phone)
      return original(table, rows)
    }
    await push(phone, remote)
    expect(await phone.outbox.count()).toBe(1)
    remote.upsert = original
    await syncOnce(phone, remote)
    expect(remote.tables.get('sessions')!.get('s1')!.title).toBe('v2 pendant envoi')
  })

  it('gère beaucoup de lignes (pagination)', async () => {
    const remote = fakeRemote()
    for (let i = 0; i < 1200; i++) {
      await remote.upsert('set_logs', [
        { id: `l${i}`, updated_at: '2026-10-20T10:00:00.000Z', owner_id: OWNER } as never,
      ])
    }
    await pull(tablet, remote)
    expect(await tablet.set_logs.count()).toBe(1200)
  })

  it('un échec réseau garde la file intacte', async () => {
    const remote = fakeRemote()
    await putRow('sessions', session('s1', 'A'), phone)
    remote.upsert = async () => {
      throw new Error('réseau coupé')
    }
    await expect(push(phone, remote)).rejects.toThrow('réseau coupé')
    expect(await phone.outbox.count()).toBe(1)
  })
})
