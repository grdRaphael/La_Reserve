import { describe, expect, it } from 'vitest'
import type { BurstPhotosResponse, SortEvent, TestBurstsResponse } from '../shared/api'
import { createTestApi } from './fake-cloudflare'

let counter = 0
function event(e: Record<string, unknown> & { type: SortEvent['type']; photoId: string }): SortEvent {
  counter += 1
  return {
    id: `00000000-0000-4000-b000-${String(counter).padStart(12, '0')}`,
    createdAt: 1_795_000_000_000 + counter,
    ...e,
  } as SortEvent
}

function importPhotoLike(n: number) {
  return {
    id: `photo-000${n}`,
    sourcePath: `2024/2024_10_15_EC Lions/IMG_${n}`,
    sourceFormat: 'CR3+JPG',
    sourceSize: 1000 + n,
    folder: '2024_10_15_EC Lions',
    takenAt: `2024-10-15T07:1${n}:00`,
    width: 6000,
    height: 4000,
    thumbKey: `thumb/p${n}.webp`,
    displayKey: `display/p${n}.webp`,
  }
}

/** Trois photos : une triée (lion, Insta), une écartée, une encore à trier. */
async function sortedSample(api: ReturnType<typeof createTestApi>) {
  await api.json('POST', '/api/import/catalog', {}, api.asImporter)
  const photos = [1, 2, 3].map((n) => ({
    id: `photo-000${n}`,
    sourcePath: `2024/2024_10_15_EC Lions/IMG_${n}`,
    sourceFormat: 'CR3+JPG',
    sourceSize: 1000 + n,
    folder: '2024_10_15_EC Lions',
    takenAt: `2024-10-15T07:1${n}:00`,
    width: 6000,
    height: 4000,
    thumbKey: `thumb/p${n}.webp`,
    displayKey: `display/p${n}.webp`,
  }))
  await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
  await api.json('POST', '/api/events', {
    events: [
      event({ type: 'photo.categorize', photoId: 'photo-0001', category: 'animals' }),
      event({ type: 'photo.tag', photoId: 'photo-0001', tagId: 'lion' }),
      event({ type: 'photo.rate', photoId: 'photo-0001', love: 4, sharpness: 3 }),
      event({ type: 'photo.usage', photoId: 'photo-0001', usage: 'insta', enabled: true, forced: true }),
      event({ type: 'photo.complete', photoId: 'photo-0001' }),
      event({ type: 'photo.reject', photoId: 'photo-0002' }),
    ],
  })
}

const count = (api: ReturnType<typeof createTestApi>, sql: string) =>
  (api.sqlite.prepare(sql).get() as { n: number }).n

describe('tri infini pour les tests (demande du 04/12)', () => {
  it('remet toutes les photos à trier, sans rien de leur ancien tri', async () => {
    const api = createTestApi({ ENDLESS_SORT: 'true' })
    await sortedSample(api)
    const response = await api.request('/api/dev/recycle', { method: 'POST' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ recycled: 2 })
    expect(count(api, "select count(*) as n from photo where status = 'to_sort'")).toBe(3)
    expect(count(api, 'select count(*) as n from photo where love is not null or category is not null')).toBe(
      0,
    )
    expect(count(api, 'select count(*) as n from photo_tag')).toBe(0)
    expect(count(api, 'select count(*) as n from photo_usage')).toBe(0)
    // Le journal des gestes est gardé.
    expect(count(api, 'select count(*) as n from event')).toBe(6)
  })

  it("n'existe pas sans le réglage, donc jamais en production", async () => {
    const api = createTestApi()
    await sortedSample(api)
    const response = await api.request('/api/dev/recycle', { method: 'POST' })
    expect(response.status).toBe(404)
    expect(count(api, "select count(*) as n from photo where status = 'to_sort'")).toBe(1)
  })
})

describe('mode test, « Photos similaires » (demande du 11/12)', () => {
  it('remet la plus grande rafale à trier, même déjà triée, et la renvoie', async () => {
    const api = createTestApi({ ENDLESS_SORT: 'true' })
    await sortedSample(api)
    // La photo 2 prise 5 s après la 1 : les deux forment une rafale.
    api.sqlite.prepare("update photo set taken_at = '2024-10-15T07:11:05' where id = 'photo-0002'").run()
    const response = await api.request('/api/dev/burst', { method: 'POST' })
    expect(response.status).toBe(200)
    const { photos } = (await response.json()) as BurstPhotosResponse
    expect(photos.map((p) => p.id)).toEqual(['photo-0001', 'photo-0002'])
    expect(photos[0]?.burstSize).toBe(2)
    expect(count(api, "select count(*) as n from photo where status = 'to_sort'")).toBe(3)
    expect(count(api, 'select count(*) as n from photo_tag')).toBe(0)
  })

  /** Deux groupes de l'import : 1 et 4 (10 s d'écart), puis 3, 5 et 6 (1 s d'écart). */
  async function twoGroups(api: ReturnType<typeof createTestApi>) {
    await sortedSample(api)
    const at = (n: number, takenAt: string) => ({ ...importPhotoLike(n), takenAt })
    const photos = [at(4, '2024-10-15T07:11:10'), at(5, '2024-10-15T07:13:01'), at(6, '2024-10-15T07:13:02')]
    await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
  }

  it('passe à la rafale suivante à chaque appui, dans l’ordre de prise de vue', async () => {
    const api = createTestApi({ ENDLESS_SORT: 'true' })
    await twoGroups(api)
    const next = async (after?: string) => {
      const response = await api.request(`/api/dev/burst${after ? `?after=${after}` : ''}`, {
        method: 'POST',
      })
      return ((await response.json()) as BurstPhotosResponse).photos.map((p) => p.id)
    }
    expect(await next()).toEqual(['photo-0001', 'photo-0004'])
    expect(await next('photo-0001')).toEqual(['photo-0003', 'photo-0005', 'photo-0006'])
    expect(await next('photo-0003')).toEqual(['photo-0001', 'photo-0004'])
  })

  it('liste les rafales à essayer avec leur nombre de photos, et amène celle choisie', async () => {
    const api = createTestApi({ ENDLESS_SORT: 'true' })
    await twoGroups(api)
    const listed = await api.request('/api/dev/bursts')
    expect(listed.status).toBe(200)
    const { bursts } = (await listed.json()) as TestBurstsResponse
    expect(bursts.map((b) => [b.burstId, b.count])).toEqual([
      ['photo-0001', 2],
      ['photo-0003', 3],
    ])
    expect(bursts[0]?.thumbUrl).toContain('/img/')
    const chosen = await api.request('/api/dev/burst?id=photo-0003', { method: 'POST' })
    const { photos } = (await chosen.json()) as BurstPhotosResponse
    expect(photos.map((p) => p.id)).toEqual(['photo-0003', 'photo-0005', 'photo-0006'])
  })

  it("n'existe pas sans le réglage", async () => {
    const api = createTestApi()
    await sortedSample(api)
    expect((await api.request('/api/dev/burst', { method: 'POST' })).status).toBe(404)
    expect((await api.request('/api/dev/bursts')).status).toBe(404)
  })
})
