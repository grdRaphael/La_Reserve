import { describe, expect, it } from 'vitest'
import type { NextPhotosResponse, PhotoCard } from '../shared/api'
import { type FetchBatch, linkExpiry, PhotoQueue } from '../src/lib/photoQueue'

const HOUR = 60 * 60 * 1000

function card(rank: number, exp = Date.now() + 10 * 24 * HOUR): PhotoCard {
  return {
    id: `p${rank}`,
    rank,
    folder: 'Lions',
    takenAt: null,
    width: 6000,
    height: 4000,
    burstId: null,
    thumbUrl: `/api/img/thumb/p${rank}.webp?exp=${exp}&sig=x`,
    displayUrl: `/api/img/display/p${rank}.webp?exp=${exp}&sig=x`,
    suggestions: [],
  }
}

/** Faux serveur : des photos rangées par rang, servies par lots après un curseur. */
function fakeServer(count: number, exp?: () => number) {
  const calls: { after?: number; limit: number }[] = []
  const fetchBatch: FetchBatch = async ({ after, limit }) => {
    calls.push({ after, limit })
    const photos = Array.from({ length: count }, (_, i) => card(i + 1, exp?.()))
      .filter((p) => after === undefined || p.rank > after)
      .slice(0, limit)
    const response: NextPhotosResponse = { photos, remaining: count }
    return response
  }
  return { fetchBatch, calls }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('file des photos', () => {
  it('affiche la première photo et précharge les 5 suivantes', async () => {
    const preloaded: string[] = []
    const { fetchBatch } = fakeServer(30)
    const queue = new PhotoQueue({ fetchBatch, preload: async (url) => void preloaded.push(url) })
    await queue.start()
    await flush()

    expect(queue.getState().current?.id).toBe('p1')
    expect(queue.getState().next?.id).toBe('p2')
    expect(queue.getState().remaining).toBe(30)
    expect(preloaded.map((url) => url.match(/p\d+/)?.[0])).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])
    expect(queue.isReady(queue.getState().next)).toBe(true)
  })

  it('redemande un lot avant d’être à court, à la suite du dernier rang reçu', async () => {
    const { fetchBatch, calls } = fakeServer(100)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    for (let i = 0; i < 12; i++) queue.advance()
    await flush()

    expect(calls[0]).toEqual({ after: undefined, limit: 20 })
    expect(calls[1]).toEqual({ after: 20, limit: 20 })
    expect(queue.getState().current?.id).toBe('p13')
  })

  it('ne montre jamais deux fois la même photo dans une session', async () => {
    const { fetchBatch } = fakeServer(45)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {}, refillBelow: 3, batchSize: 7 })
    await queue.start()
    const seen: string[] = []
    for (let i = 0; i < 45; i++) {
      seen.push(queue.getState().current?.id ?? 'vide')
      queue.advance()
      await flush()
    }
    expect(new Set(seen).size).toBe(45)
  })

  it('repart du début pour un nouveau tour quand toutes les photos sont passées', async () => {
    const { fetchBatch } = fakeServer(3)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    const seen: string[] = []
    for (let i = 0; i < 6; i++) {
      seen.push(queue.getState().current?.id ?? 'vide')
      queue.advance()
      await flush()
    }
    expect(seen).toEqual(['p1', 'p2', 'p3', 'p1', 'p2', 'p3'])
  })

  it('repart de zéro pour un nouveau tour en mode test (tri infini)', async () => {
    const { fetchBatch } = fakeServer(3)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    queue.complete()
    queue.complete()
    queue.complete()
    await flush()
    await queue.restart()
    await flush()
    expect(queue.getState().current?.id).toBe('p1')
    expect(queue.getState().remaining).toBe(3)
  })

  it('indique qu’il n’y a plus rien à trier', async () => {
    const { fetchBatch } = fakeServer(0)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    expect(queue.getState()).toMatchObject({ current: null, next: null, remaining: 0, loading: false })
  })

  it('renouvelle les liens signés bientôt expirés, sans changer l’ordre', async () => {
    let now = 0
    let exp = 30 * HOUR
    const { fetchBatch, calls } = fakeServer(50, () => exp)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {}, now: () => now })
    await queue.start()
    queue.advance() // p2 affichée, p3… en réserve

    now = 29.5 * HOUR // moins d'une heure avant l'expiration
    exp = 60 * HOUR
    await queue.renewIfStale()

    expect(calls.at(-1)).toMatchObject({ after: 2 })
    expect(queue.getState().next?.id).toBe('p3')
    expect(linkExpiry(queue.getState().next?.displayUrl ?? '')).toBe(60 * HOUR)
  })

  it('signale une erreur réseau sans planter, et repart au lot suivant', async () => {
    let fail = true
    const { fetchBatch } = fakeServer(10)
    const flaky: FetchBatch = async (options) => {
      if (fail) throw new Error('réseau coupé')
      return fetchBatch(options)
    }
    const queue = new PhotoQueue({ fetchBatch: flaky, preload: async () => {} })
    await queue.start()
    expect(queue.getState()).toMatchObject({ current: null, error: 'réseau coupé' })

    fail = false
    queue.advance()
    await flush()
    await flush()
    expect(queue.getState()).toMatchObject({ current: { id: 'p1' }, error: null })
  })

  it('ne démarre qu’une fois, même si l’écran est monté deux fois', async () => {
    const { fetchBatch, calls } = fakeServer(50)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await Promise.all([queue.start(), queue.start()])
    expect(calls).toHaveLength(1)
    expect(queue.getState().current?.id).toBe('p1')
  })

  it('ne montre jamais deux photos de la même rafale à la suite', async () => {
    // Rangs 1 à 4 : une rafale de 3 photos d'affilée, puis des photos seules.
    const bursts: Record<number, string> = { 1: 'r1', 2: 'r1', 3: 'r1', 6: 'r2', 7: 'r2' }
    const fetchBatch: FetchBatch = async ({ after, limit }) => {
      const photos = Array.from({ length: 12 }, (_, i) => ({
        ...card(i + 1),
        burstId: bursts[i + 1] ?? null,
      }))
        .filter((p) => after === undefined || p.rank > after)
        .slice(0, limit)
      return { photos, remaining: 12 }
    }
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    const order: PhotoCard[] = []
    for (let i = 0; i < 12; i++) {
      const current = queue.getState().current
      if (current) order.push(current)
      queue.complete()
      await flush()
    }
    expect(order).toHaveLength(12)
    for (let i = 1; i < order.length; i++) {
      const [a, b] = [order[i - 1], order[i]]
      if (a?.burstId) expect(b?.burstId).not.toBe(a.burstId)
    }
  })

  it('une photo traitée quitte la file pour de bon et le compteur baisse', async () => {
    const { fetchBatch } = fakeServer(3)
    // Comme dans l'app : le geste attend dans la boîte d'envoi tant que le serveur ne l'a pas reçu.
    const outbox = new Set<string>()
    const queue = new PhotoQueue({
      fetchBatch,
      preload: async () => {},
      isPending: (id) => outbox.has(id),
      pendingCount: () => outbox.size,
    })
    await queue.start()
    outbox.add('p1')
    queue.complete() // p1 traitée
    await flush()
    expect(queue.getState().remaining).toBe(2)
    queue.advance() // p2 passée sans décision : elle reviendra au tour suivant
    queue.advance()
    await flush()
    await flush()
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      seen.push(queue.getState().current?.id ?? 'vide')
      queue.advance()
      await flush()
    }
    expect(seen).not.toContain('p1')
  })

  it('ne redonne pas une photo dont le geste attend encore dans la boîte d’envoi', async () => {
    const { fetchBatch } = fakeServer(5)
    const pending = new Set(['p1', 'p2'])
    const queue = new PhotoQueue({
      fetchBatch,
      preload: async () => {},
      isPending: (id) => pending.has(id),
      pendingCount: () => pending.size,
    })
    await queue.start()
    expect(queue.getState().current?.id).toBe('p3')
    expect(queue.getState().remaining).toBe(3)
  })

  it('rafale : la meilleure prend la place, les autres partent, et peuvent revenir', async () => {
    const { fetchBatch } = fakeServer(10)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    await flush()
    const best = card(6)
    queue.replaceCurrent(best)
    expect(queue.getState().current?.id).toBe('p6')
    expect(queue.getState().next?.id).toBe('p1')

    queue.discard(['p1', 'p3'])
    expect(queue.getState().remaining).toBe(8)
    const seen: string[] = []
    for (let i = 0; i < 8; i++) {
      const photo = queue.complete()
      if (photo) seen.push(photo.id)
    }
    expect(seen).not.toContain('p1')
    expect(seen).not.toContain('p3')
    expect(seen).not.toContain('p6')

    queue.forget(['p1', 'p3'])
    expect(queue.getState().remaining).toBe(2)
  })

  it('rafale : les photos gardées en plus passent juste après, l’une derrière l’autre', async () => {
    const { fetchBatch } = fakeServer(10)
    const queue = new PhotoQueue({ fetchBatch, preload: async () => {} })
    await queue.start()
    await flush()
    const burst = [card(7), card(8), card(9)].map((photo) => ({ ...photo, burstId: 'b' }))
    queue.replaceCurrent(burst[0] as PhotoCard)
    queue.putNext([burst[1] as PhotoCard, burst[2] as PhotoCard])
    expect(queue.getState().next?.id).toBe('p8')
    expect(queue.complete()?.id).toBe('p8')
    expect(queue.complete()?.id).toBe('p9')
    expect(queue.complete()?.id).toBe('p1')
  })
})
