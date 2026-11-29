import { describe, expect, it } from 'vitest'
import type { PhotoCard } from '../shared/api'
import {
  freshHistory,
  HISTORY_MAX,
  type HistoryEntry,
  pushHistory,
  removeFromHistory,
} from '../src/lib/history'
import { PhotoQueue } from '../src/lib/photoQueue'

const HOUR = 60 * 60 * 1000

function card(id: string, exp = Date.now() + 30 * HOUR): PhotoCard {
  return {
    id,
    rank: 1,
    folder: 'Lions',
    takenAt: null,
    width: 6000,
    height: 4000,
    burstId: null,
    thumbUrl: `/api/img/thumb/${id}.webp?exp=${exp}&sig=x`,
    displayUrl: `/api/img/display/${id}.webp?exp=${exp}&sig=x`,
    suggestions: [],
  }
}

const entry = (id: string, exp?: number): HistoryEntry => ({
  photo: card(id, exp),
  emoji: '🦁',
  summary: 'Lion',
  at: 0,
})

describe('historique des dernières photos (ticket n°22)', () => {
  it('garde les 50 dernières, la plus récente en tête, sans doublon', () => {
    let history: HistoryEntry[] = []
    for (let i = 0; i < 60; i++) history = pushHistory(history, entry(`p${i}`))
    history = pushHistory(history, entry('p30'))
    expect(history).toHaveLength(HISTORY_MAX)
    expect(history[0]?.photo.id).toBe('p30')
    expect(history.filter((h) => h.photo.id === 'p30')).toHaveLength(1)
  })

  it('retire une photo rouverte, et oublie celles dont les liens vont expirer', () => {
    const history = [entry('a'), entry('b', Date.now() + 10 * 60 * 1000)]
    expect(removeFromHistory(history, 'a').map((h) => h.photo.id)).toEqual(['b'])
    expect(freshHistory(history).map((h) => h.photo.id)).toEqual(['a'])
  })
})

describe('rouvrir une photo dans la file', () => {
  it('la photo rouverte revient à l’écran, la photo en cours passe juste après, le compteur remonte', async () => {
    const photos = [card('p1'), card('p2'), card('p3')]
    const queue = new PhotoQueue({
      fetchBatch: async () => ({ photos, remaining: 3 }),
      preload: async () => {},
    })
    await queue.start()
    queue.complete() // p1 triée, p2 affichée
    expect(queue.getState()).toMatchObject({ current: { id: 'p2' }, remaining: 2 })

    queue.reopen(card('p1'))
    expect(queue.getState()).toMatchObject({ current: { id: 'p1' }, next: { id: 'p2' }, remaining: 3 })
  })
})
