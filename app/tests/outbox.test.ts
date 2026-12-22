import { describe, expect, it } from 'vitest'
import type { EventsResponse, SortEvent } from '../shared/api'
import { Outbox, type OutboxStorage, type SendEvents } from '../src/lib/outbox'

function memoryStorage(): OutboxStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  }
}

let counter = 0
function gesture(type: SortEvent['type'] = 'photo.complete', photoId = 'p1'): SortEvent {
  counter += 1
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    type,
    photoId,
    createdAt: 1_795_000_000_000 + counter,
  } as SortEvent
}

function okServer() {
  const received: SortEvent[][] = []
  const send: SendEvents = async (events) => {
    received.push(events)
    const response: EventsResponse = {
      results: events.map((e) => ({ id: e.id, status: 'applied' })),
      milestones: [],
      progress: [],
      tokens: 0,
      sortedCount: 0,
    }
    return response
  }
  return { send, received }
}

describe('boîte d’envoi des gestes', () => {
  it('envoie un geste tout de suite et vide la boîte', async () => {
    const { send, received } = okServer()
    const outbox = new Outbox({ send, storage: memoryStorage() })
    outbox.add(gesture())
    await outbox.flush()
    expect(received).toHaveLength(1)
    expect(outbox.getState()).toMatchObject({ pending: 0, error: null })
  })

  it('garde les gestes hors connexion et les renvoie plus tard, sans rien perdre', async () => {
    let online = false
    const { send: okSend, received } = okServer()
    const send: SendEvents = async (events) => {
      if (!online) throw new Error('Failed to fetch')
      return okSend(events)
    }
    const retries: (() => void)[] = []
    const outbox = new Outbox({ send, storage: memoryStorage(), schedule: (cb) => void retries.push(cb) })

    outbox.add(gesture('photo.complete', 'p1'))
    outbox.add(gesture('photo.reject', 'p2'))
    await outbox.flush()
    expect(outbox.getState()).toMatchObject({ pending: 2, error: 'Failed to fetch' })
    expect(retries).toHaveLength(1) // une seule nouvelle tentative programmée

    online = true
    retries[0]?.()
    await outbox.flush()
    expect(outbox.getState()).toMatchObject({ pending: 0, error: null })
    expect(received.flat().map((e) => e.photoId)).toEqual(['p1', 'p2'])
  })

  it('retrouve les gestes non envoyés après la fermeture de l’app', async () => {
    const storage = memoryStorage()
    const offline: SendEvents = async () => {
      throw new Error('hors ligne')
    }
    const before = new Outbox({ send: offline, storage, schedule: () => {} })
    before.add(gesture('photo.complete', 'p7'))
    await before.flush()

    const { send, received } = okServer()
    const after = new Outbox({ send, storage })
    expect(after.getState().pending).toBe(1)
    expect(after.treatedPhotos()).toEqual(new Set(['p7']))
    expect(after.pendingCount()).toBe(1)
    await after.flush()
    expect(received.flat().map((e) => e.photoId)).toEqual(['p7'])
  })

  it('sait quelles photos sont traitées, même quand un geste est annulé ensuite', () => {
    const outbox = new Outbox({ send: () => new Promise(() => {}), storage: memoryStorage() })
    for (const [type, photoId] of [
      ['photo.complete', 'gardée'],
      ['photo.reject', 'écartée'],
      ['photo.complete', 'annulée'],
      ['photo.reset', 'annulée'],
      ['photo.reject', 'restaurée'],
      ['photo.restore', 'restaurée'],
      ['photo.complete', 'écartée puis restaurée'],
      ['photo.reject', 'écartée puis restaurée'],
      ['photo.restore', 'écartée puis restaurée'],
    ] as const)
      outbox.add(gesture(type, photoId))
    expect(outbox.treatedPhotos()).toEqual(new Set(['gardée', 'écartée', 'écartée puis restaurée']))
  })

  it('retire aussi les gestes refusés ou déjà reçus : le serveur a tranché', async () => {
    const send: SendEvents = async (events) => ({
      results: events.map((e, i) => ({ id: e.id, status: i === 0 ? 'duplicate' : 'rejected' })),
      milestones: [],
      progress: [],
      tokens: 0,
      sortedCount: 0,
    })
    const outbox = new Outbox({ send, storage: memoryStorage() })
    outbox.add(gesture())
    outbox.add(gesture())
    await outbox.flush()
    expect(outbox.getState().pending).toBe(0)
  })

  it('attend de plus en plus longtemps entre les tentatives, sans dépasser une minute', async () => {
    const delays: number[] = []
    const send: SendEvents = async () => {
      throw new Error('réseau coupé')
    }
    let retry: (() => void) | undefined
    const outbox = new Outbox({
      send,
      storage: memoryStorage(),
      schedule: (cb, delay) => {
        delays.push(delay)
        retry = cb
      },
    })
    outbox.add(gesture())
    for (let i = 0; i < 8; i++) {
      await outbox.flush()
      retry?.()
    }
    await outbox.flush()
    expect(delays.slice(0, 4)).toEqual([1000, 2000, 4000, 8000])
    expect(Math.max(...delays)).toBe(60_000)
  })

  it('transmet la réponse du serveur (paliers, tokens) à l’écran', async () => {
    const { send } = okServer()
    const responses: EventsResponse[] = []
    const outbox = new Outbox({ send, storage: memoryStorage(), onResponse: (r) => void responses.push(r) })
    outbox.add(gesture())
    await outbox.flush()
    expect(responses).toHaveLength(1)
  })
})
