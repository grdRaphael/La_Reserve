import { describe, expect, it } from 'vitest'
import { outingLabel } from '../server/routes/library'
import {
  type LibraryOverviewResponse,
  type LibraryPhotosResponse,
  type SortEvent,
  UNTAGGED_KEY,
} from '../shared/api'
import { createTestApi } from './fake-cloudflare'

let counter = 0
function event(e: Record<string, unknown> & { type: SortEvent['type']; photoId: string }): SortEvent {
  counter += 1
  return {
    id: `00000000-0000-4000-a000-${String(counter).padStart(12, '0')}`,
    createdAt: 1_795_000_000_000 + counter,
    ...e,
  } as SortEvent
}

/**
 * Cinq photos : trois lions gardés (dont un Waouh net pour l'Expo), une girafe gardée dans une
 * autre sortie, une photo écartée.
 */
async function sample() {
  const api = createTestApi()
  await api.json('POST', '/api/import/catalog', {}, api.asImporter)
  const photos = [1, 2, 3, 4, 5].map((n) => {
    const folder = n === 4 ? '2024_10_16_Giraffe Sunset' : '2024_10_15_EC Lions'
    return {
      id: `photo-000${n}`,
      sourcePath: `2024/${folder}/IMG_${n}`,
      sourceFormat: 'CR3+JPG',
      sourceSize: 1000 + n,
      folder,
      takenAt: `2024-10-1${n === 4 ? 6 : 5}T07:1${n}:00`,
      width: 6000,
      height: 4000,
      thumbKey: `thumb/p${n}.webp`,
      displayKey: `display/p${n}.webp`,
    }
  })
  await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
  const keep = (photoId: string, tagId: string, love: number, sharpness: number) => [
    event({ type: 'photo.categorize', photoId, category: 'animals' }),
    event({ type: 'photo.tag', photoId, tagId }),
    event({ type: 'photo.rate', photoId, love, sharpness }),
    event({ type: 'photo.complete', photoId }),
  ]
  await api.json('POST', '/api/events', {
    events: [
      ...keep('photo-0001', 'lion', 4, 3),
      event({ type: 'photo.usage', photoId: 'photo-0001', usage: 'expo', enabled: true, forced: true }),
      ...keep('photo-0002', 'lion', 3, 2),
      ...keep('photo-0003', 'lion', 2, 3),
      ...keep('photo-0004', 'girafe', 4, 1),
      event({ type: 'photo.reject', photoId: 'photo-0005' }),
    ],
  })
  return api
}

describe('galerie des photos triées', () => {
  it('range les photos gardées en dossiers, avec leurs nombres et leurs vignettes', async () => {
    const api = await sample()
    const response = await api.request('/api/library')
    expect(response.status).toBe(200)
    const body = (await response.json()) as LibraryOverviewResponse
    expect(body.sorted).toBe(4)
    expect(body.rejected).toBe(1)

    const lion = body.folders.find((f) => f.group === 'subject' && f.key === 'lion')
    expect(lion).toMatchObject({ label: 'Lion', count: 3, wow: 1, level: 0 })
    // La vignette du Waouh net passe en premier.
    expect(lion?.covers).toHaveLength(3)
    expect(lion?.covers[0]).toContain('thumb/p1.webp')

    const outings = body.folders.filter((f) => f.group === 'outing')
    expect(outings.map((f) => [f.label, f.count])).toEqual([
      ['EC Lions', 3],
      ['Giraffe Sunset', 1],
    ])
    expect(body.folders.find((f) => f.group === 'usage')).toMatchObject({ key: 'expo', count: 1 })
    expect(body.folders.filter((f) => f.group === 'love').map((f) => [f.label, f.count])).toEqual([
      ['Waouh', 2],
      ['Belle', 1],
      ['Bof', 1],
    ])
  })

  it("donne les photos d'un dossier avec leur tri, et le compte de chaque puce", async () => {
    const api = await sample()
    const response = await api.request('/api/library/photos?group=subject&key=lion')
    const body = (await response.json()) as LibraryPhotosResponse
    expect(body.total).toBe(3)
    expect(body.photos.map((p) => p.id)).toEqual(['photo-0001', 'photo-0002', 'photo-0003'])
    expect(body.photos[0]).toMatchObject({ love: 4, sharpness: 3, tagIds: ['lion'], usages: ['expo'] })
    expect(body.counts).toEqual({ all: 3, wow: 1, sharp: 2, expo: 1, insta: 0 })
    expect(body.nextOffset).toBeNull()
  })

  it('réunit les photos gardées sans tag dans un dossier, en tête des sujets', async () => {
    const api = await sample()
    const before = (await (await api.request('/api/library')).json()) as LibraryOverviewResponse
    expect(before.folders.some((f) => f.key === UNTAGGED_KEY)).toBe(false)

    await api.json('POST', '/api/events', {
      events: [
        event({ type: 'photo.reset', photoId: 'photo-0002' }),
        event({ type: 'photo.rate', photoId: 'photo-0002', love: 4, sharpness: 3 }),
        event({ type: 'photo.complete', photoId: 'photo-0002' }),
      ],
    })
    const after = (await (await api.request('/api/library')).json()) as LibraryOverviewResponse
    expect(after.sorted).toBe(4)
    expect(after.folders[0]).toMatchObject({ group: 'subject', key: UNTAGGED_KEY, count: 1, wow: 1 })
    expect(after.folders[0]?.covers).toHaveLength(1)
    const photos = (await (
      await api.request(`/api/library/photos?group=subject&key=${UNTAGGED_KEY}`)
    ).json()) as LibraryPhotosResponse
    expect(photos.photos.map((p) => p.id)).toEqual(['photo-0002'])
    expect(photos.counts).toMatchObject({ all: 1, wow: 1 })
  })

  it('cumule les puces et pagine', async () => {
    const api = await sample()
    const sharp = (await (
      await api.request('/api/library/photos?group=subject&key=lion&chips=sharp')
    ).json()) as LibraryPhotosResponse
    expect(sharp.photos.map((p) => p.id)).toEqual(['photo-0001', 'photo-0003'])
    const both = (await (
      await api.request('/api/library/photos?chips=sharp,wow')
    ).json()) as LibraryPhotosResponse
    expect(both.photos.map((p) => p.id)).toEqual(['photo-0001'])

    const first = (await (await api.request('/api/library/photos?limit=2')).json()) as LibraryPhotosResponse
    expect(first.total).toBe(4)
    expect(first.nextOffset).toBe(2)
    const next = (await (
      await api.request('/api/library/photos?limit=2&offset=2')
    ).json()) as LibraryPhotosResponse
    expect(next.photos.map((p) => p.id)).toEqual(['photo-0003', 'photo-0004'])
    expect(next.nextOffset).toBeNull()
  })

  it('montre les photos écartées à part', async () => {
    const api = await sample()
    const body = (await (
      await api.request('/api/library/photos?status=rejected')
    ).json()) as LibraryPhotosResponse
    expect(body.photos.map((p) => p.id)).toEqual(['photo-0005'])
  })

  it('lit le nom des sorties sans leur date', () => {
    expect(outingLabel('2024_10_15_EC Lions Zebra')).toBe('EC Lions Zebra')
    expect(outingLabel('2024/2024-10-16 Leopard')).toBe('Leopard')
    expect(outingLabel('Divers')).toBe('Divers')
  })
})
