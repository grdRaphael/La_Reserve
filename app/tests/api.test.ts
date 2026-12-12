import { beforeEach, describe, expect, it } from 'vitest'
import { signImageUrl } from '../server/images'
import type {
  BurstPhotosResponse,
  EventsResponse,
  ImportKnownResponse,
  ImportPhoto,
  NextPhotosResponse,
  ProgressResponse,
  RejectedPhotosResponse,
  SortEvent,
  TagsResponse,
} from '../shared/api'
import { SUBJECTS } from '../shared/catalog'
import { createTestApi, IMAGE_SIGNING_KEY } from './fake-cloudflare'

type Api = ReturnType<typeof createTestApi>
let api: Api

function importPhoto(n: number, overrides: Partial<ImportPhoto> = {}): ImportPhoto {
  return {
    id: `photo-${String(n).padStart(4, '0')}`,
    sourcePath: `2024/2024_10_15_EC Lions Zebra/IMG_${n}`,
    sourceFormat: 'CR3+JPG',
    folder: '2024_10_15_EC Lions Zebra',
    takenAt: '2024-10-15T07:12:00',
    width: 6000,
    height: 4000,
    thumbKey: `thumb/photo-${n}.webp`,
    displayKey: `display/photo-${n}.webp`,
    ...overrides,
  }
}

/** Prépare une base comme après un import : la liste des sujets et `count` photos. */
async function seed(count: number) {
  await api.json('POST', '/api/import/catalog', {}, api.asImporter)
  const photos = Array.from({ length: count }, (_, i) => importPhoto(i + 1))
  const res = await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
  expect(res.status).toBe(200)
  return photos
}

let eventCounter = 0
function sortEvent(e: Record<string, unknown> & { type: SortEvent['type']; photoId: string }): SortEvent {
  eventCounter += 1
  const id = `00000000-0000-4000-8000-${String(eventCounter).padStart(12, '0')}`
  return { id, createdAt: Date.UTC(2026, 10, 29, 10, 0, eventCounter % 60), ...e } as SortEvent
}

async function send(...events: SortEvent[]): Promise<EventsResponse> {
  const res = await api.json('POST', '/api/events', { events })
  expect(res.status).toBe(200)
  return (await res.json()) as EventsResponse
}

function photoRow(id: string) {
  return api.sqlite.prepare('SELECT status, category, love, sharpness FROM photo WHERE id = ?').get(id)
}

beforeEach(() => {
  api = createTestApi()
})

describe('import (script sur l’ordinateur)', () => {
  it('refuse tout appel sans le jeton du script ni compte connecté', async () => {
    api = createTestApi({ APP_ENV: 'preview' })
    const res = await api.json('POST', '/api/import/photos', { photos: [importPhoto(1)] })
    expect(res.status).toBe(401)
    const wrong = await api.json('POST', '/api/import/catalog', {}, { Authorization: 'Bearer faux' })
    expect(wrong.status).toBe(401)
  })

  it('reste fermé tant que le jeton n’est pas réglé sur le serveur', async () => {
    api = createTestApi({ APP_ENV: 'preview', IMPORT_TOKEN: undefined })
    const res = await api.json('POST', '/api/import/catalog', {}, api.asImporter)
    expect(res.status).toBe(503)
  })

  it('crée les sujets de la liste de départ, sans doublon si on recommence', async () => {
    await api.json('POST', '/api/import/catalog', {}, api.asImporter)
    await api.json('POST', '/api/import/catalog', {}, api.asImporter)
    const res = await api.request('/api/tags')
    const { tags } = (await res.json()) as TagsResponse
    expect(tags).toHaveLength(SUBJECTS.length)
    expect(tags.find((t) => t.id === 'lion')).toMatchObject({ label: 'Lion', emoji: '🦁', kind: 'subject' })
  })

  it('crée les photos puis les met à jour sans toucher au tri déjà fait', async () => {
    await seed(2)
    await send(sortEvent({ type: 'photo.categorize', photoId: 'photo-0001', category: 'animals' }))
    const rankBefore = api.sqlite.prepare("SELECT shuffle_rank FROM photo WHERE id = 'photo-0001'").get()

    const again = await api.json(
      'POST',
      '/api/import/photos',
      { photos: [importPhoto(1, { width: 4000 }), importPhoto(3)] },
      api.asImporter,
    )
    expect(await again.json()).toEqual({ created: 1, updated: 1 })
    expect(photoRow('photo-0001')).toMatchObject({ category: 'animals' })
    expect(api.sqlite.prepare("SELECT width, shuffle_rank FROM photo WHERE id = 'photo-0001'").get()).toEqual(
      {
        width: 4000,
        shuffle_rank: rankBefore?.shuffle_rank,
      },
    )
  })

  it("garde l'empreinte de l'original (sa taille), pour le retrouver s'il est déplacé", async () => {
    await api.json(
      'POST',
      '/api/import/photos',
      { photos: [importPhoto(1, { sourceSize: 26_214_400 })] },
      api.asImporter,
    )
    expect(api.sqlite.prepare("SELECT source_size FROM photo WHERE id = 'photo-0001'").get()).toEqual({
      source_size: 26_214_400,
    })
  })

  it('suggère les sujets cités dans le nom du dossier', async () => {
    await seed(1)
    const suggestions = api.sqlite
      .prepare("SELECT tag_id, source FROM photo_suggestion WHERE photo_id = 'photo-0001' ORDER BY tag_id")
      .all()
    expect(suggestions).toEqual([
      { tag_id: 'lion', source: 'folder' },
      { tag_id: 'zebre', source: 'folder' },
    ])
  })

  it('liste les photos déjà en ligne, pour ne renvoyer que les nouvelles', async () => {
    await seed(2)
    const res = await api.request('/api/import/photos', { headers: api.asImporter })
    const body = (await res.json()) as ImportKnownResponse
    expect(body.photos.map((p) => p.id).sort()).toEqual(['photo-0001', 'photo-0002'])
    expect(body.photos[0]?.hasHd).toBe(false)
  })

  it('refuse une fiche mal formée en expliquant pourquoi', async () => {
    const res = await api.json(
      'POST',
      '/api/import/photos',
      { photos: [{ ...importPhoto(1), displayKey: 'ailleurs/photo.webp' }] },
      api.asImporter,
    )
    expect(res.status).toBe(400)
    const body = (await res.json()) as { issues: { path: string }[] }
    expect(body.issues[0]?.path).toBe('photos.0.displayKey')
  })

  it('range les images dans R2, seulement aux bons endroits et dans les bons formats', async () => {
    const image = new Uint8Array([1, 2, 3, 4])
    const put = (key: string, type = 'image/webp') =>
      api.request(`/api/import/files/${key}`, {
        method: 'PUT',
        headers: { ...api.asImporter, 'Content-Type': type },
        body: image,
      })
    expect((await put('display/photo-1.webp')).status).toBe(201)
    expect(api.photos.objects.get('display/photo-1.webp')?.contentType).toBe('image/webp')
    expect((await put('secret/photo-1.webp')).status).toBe(400)
    expect((await put('display/photo-1.txt', 'text/plain')).status).toBe(415)
  })
})

describe('rafales (ticket n°34)', () => {
  /** Une rafale de 3 photos (prises à une seconde d'écart) et une photo seule, bien plus tard. */
  async function seedBurst() {
    await api.json('POST', '/api/import/catalog', {}, api.asImporter)
    const photos = [
      importPhoto(1, { takenAt: '2024-10-15T07:12:02' }),
      importPhoto(2, { takenAt: '2024-10-15T07:12:00' }),
      importPhoto(3, { takenAt: '2024-10-15T07:12:01' }),
      importPhoto(4, { takenAt: '2024-10-15T08:00:00' }),
    ]
    await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
  }

  it('dit pour chaque photo combien de photos de sa rafale restent à trier', async () => {
    await seedBurst()
    const body = (await (await api.request('/api/photos/next?limit=10')).json()) as NextPhotosResponse
    const sizes = Object.fromEntries(body.photos.map((p) => [p.id, p.burstSize]))
    expect(sizes).toEqual({ 'photo-0001': 3, 'photo-0002': 3, 'photo-0003': 3, 'photo-0004': 1 })
  })

  it('regroupe les photos d’une même scène à l’import, même envoyées en plusieurs fois', async () => {
    await api.json('POST', '/api/import/catalog', {}, api.asImporter)
    const send = (photos: ImportPhoto[]) => api.json('POST', '/api/import/photos', { photos }, api.asImporter)
    const groups = () =>
      Object.fromEntries(
        api.sqlite
          .prepare('select id, burst_id as burstId from photo order by id')
          .all()
          .map((row) => [(row as { id: string }).id, (row as { burstId: string | null }).burstId]),
      )
    // Le groupe envoyé par l'import est ignoré : c'est le serveur qui décide.
    await send([
      importPhoto(1, { takenAt: '2024-10-15T07:12:00', burstId: 'faux' }),
      importPhoto(2, { takenAt: '2024-10-15T07:12:25' }),
    ])
    // Plus tard, une photo du même moment arrive, et une autre 40 s après : seule la première rejoint.
    await send([
      importPhoto(3, { takenAt: '2024-10-15T07:12:50' }),
      importPhoto(4, { takenAt: '2024-10-15T07:13:30' }),
    ])
    expect(groups()).toEqual({
      'photo-0001': 'photo-0001',
      'photo-0002': 'photo-0001',
      'photo-0003': 'photo-0001',
      'photo-0004': null,
    })
    // Recalcul de toute la réserve sans rien réimporter, par exemple après un changement de règle.
    api.sqlite.prepare("update photo set burst_id = 'ancien'").run()
    const res = await api.json('POST', '/api/import/regroup', {}, api.asImporter)
    expect(await res.json()).toEqual({ grouped: 3 })
    expect(groups()['photo-0004']).toBeNull()
    expect(groups()['photo-0003']).toBe('photo-0001')
  })

  it('donne les photos de la rafale encore à trier, dans l’ordre de prise de vue', async () => {
    await seedBurst()
    await send(sortEvent({ type: 'photo.reject', photoId: 'photo-0003' }))
    const res = await api.request('/api/photos/burst/photo-0002')
    expect(res.status).toBe(200)
    const { photos } = (await res.json()) as BurstPhotosResponse
    expect(photos.map((p) => p.id)).toEqual(['photo-0002', 'photo-0001'])
    expect(photos[0]?.burstSize).toBe(2)
    expect(photos[0]?.displayUrl).toMatch(/^\/api\/img\/display\//)
    const empty = (await (await api.request('/api/photos/burst/inconnue')).json()) as BurstPhotosResponse
    expect(empty.photos).toEqual([])
  })

  it('mode test : amène la plus grande rafale encore à trier, ou rien', async () => {
    await seedBurst()
    const some = async () =>
      ((await (await api.request('/api/photos/burst')).json()) as BurstPhotosResponse).photos
    expect((await some()).map((p) => p.id)).toEqual(['photo-0002', 'photo-0003', 'photo-0001'])
    await send(sortEvent({ type: 'photo.reject', photoId: 'photo-0003' }))
    await send(sortEvent({ type: 'photo.reject', photoId: 'photo-0001' }))
    expect(await some()).toEqual([])
  })
})

describe('GET /api/photos/next', () => {
  it('donne les photos à trier dans l’ordre tiré au hasard, avec des liens signés', async () => {
    await seed(8)
    const res = await api.request('/api/photos/next?limit=3')
    const { photos, remaining } = (await res.json()) as NextPhotosResponse
    expect(remaining).toBe(8)
    expect(photos).toHaveLength(3)
    const ranks = photos.map((p) => p.rank)
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    expect(photos[0]?.displayUrl).toMatch(/^\/api\/img\/display\/photo-\d+\.webp\?exp=\d+&sig=[\w-]+$/)
    expect(photos[0]?.suggestions.map((s) => s.tagId).sort()).toEqual(['lion', 'zebre'])
  })

  it('continue après la dernière photo reçue, sans jamais redonner la même', async () => {
    await seed(6)
    const first = (await (await api.request('/api/photos/next?limit=3')).json()) as NextPhotosResponse
    const last = first.photos.at(-1)?.rank
    const next = (await (
      await api.request(`/api/photos/next?limit=3&after=${last}`)
    ).json()) as NextPhotosResponse
    const ids = [...first.photos, ...next.photos].map((p) => p.id)
    expect(new Set(ids).size).toBe(6)
  })

  it('ne redonne pas les photos triées ou écartées', async () => {
    const photos = await seed(3)
    await send(
      sortEvent({ type: 'photo.complete', photoId: photos[0]?.id ?? '' }),
      sortEvent({ type: 'photo.reject', photoId: photos[1]?.id ?? '' }),
    )
    const body = (await (await api.request('/api/photos/next')).json()) as NextPhotosResponse
    expect(body.photos.map((p) => p.id)).toEqual([photos[2]?.id])
    expect(body.remaining).toBe(1)
  })

  it('refuse un nombre de photos hors limites', async () => {
    expect((await api.request('/api/photos/next?limit=500')).status).toBe(400)
  })

  it('reste fermé si la clé de signature n’est pas réglée', async () => {
    api = createTestApi({ IMAGE_SIGNING_KEY: undefined })
    expect((await api.request('/api/photos/next')).status).toBe(503)
  })
})

describe('GET /api/img/… (liens signés)', () => {
  async function linkTo(key: string) {
    await seed(1)
    await api.request(`/api/import/files/${key}`, {
      method: 'PUT',
      headers: { ...api.asImporter, 'Content-Type': 'image/webp' },
      body: new Uint8Array([9, 9, 9]),
    })
    const body = (await (await api.request('/api/photos/next')).json()) as NextPhotosResponse
    return body.photos[0]?.displayUrl ?? ''
  }

  it('sert l’image avec un lien signé, et la garde en cache sur le téléphone', async () => {
    const url = await linkTo('display/photo-1.webp')
    const res = await api.request(url)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/webp')
    expect(res.headers.get('Cache-Control')).toMatch(/^private, max-age=\d+, immutable$/)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([9, 9, 9]))

    const again = await api.request(url, { headers: { 'If-None-Match': res.headers.get('ETag') ?? '' } })
    expect(again.status).toBe(304)
  })

  it('refuse un lien sans signature, falsifié ou modifié pour une autre image', async () => {
    const url = await linkTo('display/photo-1.webp')
    expect((await api.request('/api/img/display/photo-1.webp')).status).toBe(403)
    expect((await api.request(url.replace(/sig=[\w-]+/, 'sig=AAAA'))).status).toBe(403)
    expect((await api.request(url.replace('photo-1', 'photo-2'))).status).toBe(403)
    expect((await api.request(url.replace(/exp=\d+/, `exp=${Date.now() + 999_999_999}`))).status).toBe(403)
  })

  it('refuse un lien bien signé mais expiré', async () => {
    await linkTo('display/photo-1.webp')
    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000
    const expired = await signImageUrl('display/photo-1.webp', IMAGE_SIGNING_KEY, threeDaysAgo)
    expect((await api.request(expired)).status).toBe(403)
    // Le même lien signé aujourd'hui fonctionne : seule la date d'expiration fait la différence.
    const fresh = await signImageUrl('display/photo-1.webp', IMAGE_SIGNING_KEY)
    expect((await api.request(fresh)).status).toBe(200)
  })
})

describe('POST /api/events (gestes du tri)', () => {
  beforeEach(async () => {
    await seed(3)
  })

  it('crée le tag masqué d’un aspect photo la première fois qu’il est posé (ticket n°62)', async () => {
    const photoId = 'photo-0001'
    const tagId = 'aspect-cadrage-gros-plan-tete'
    const { results } = await send(sortEvent({ type: 'photo.tag', photoId, tagId }))
    expect(results.map((r) => r.status)).toEqual(['applied'])
    expect(api.sqlite.prepare('SELECT kind, label, hidden FROM tag WHERE id = ?').get(tagId)).toEqual({
      kind: 'mood',
      label: 'Cadrage : Gros plan tête',
      hidden: 1,
    })
    const again = await send(sortEvent({ type: 'photo.tag', photoId: 'photo-0002', tagId }))
    expect(again.results.map((r) => r.status)).toEqual(['applied'])
    const unknown = await send(sortEvent({ type: 'photo.tag', photoId, tagId: 'aspect-inconnu' }))
    expect(unknown.results.map((r) => r.status)).toEqual(['rejected'])
  })

  it('enregistre catégorie, tags, appréciation, usage et fin du tri', async () => {
    const photoId = 'photo-0001'
    const { results } = await send(
      sortEvent({ type: 'photo.categorize', photoId, category: 'animals' }),
      sortEvent({ type: 'photo.tag', photoId, tagId: 'lion' }),
      sortEvent({ type: 'photo.rate', photoId, love: 4, sharpness: 3 }),
      sortEvent({ type: 'photo.usage', photoId, usage: 'insta', enabled: true }),
      sortEvent({ type: 'photo.complete', photoId }),
    )
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied', 'applied', 'applied'])
    expect(photoRow(photoId)).toEqual({ status: 'sorted', category: 'animals', love: 4, sharpness: 3 })
    expect(api.sqlite.prepare('SELECT tag_id FROM photo_tag').all()).toEqual([{ tag_id: 'lion' }])
    expect(api.sqlite.prepare('SELECT usage, enabled, forced FROM photo_usage').get()).toEqual({
      usage: 'insta',
      enabled: 1,
      forced: 1,
    })
  })

  it('garde la différence entre un usage proposé par les règles et un usage choisi à la main', async () => {
    await send(
      sortEvent({ type: 'photo.usage', photoId: 'photo-0002', usage: 'expo', enabled: true, forced: false }),
      sortEvent({ type: 'photo.usage', photoId: 'photo-0002', usage: 'insta', enabled: false }),
    )
    expect(
      api.sqlite
        .prepare(
          "SELECT usage, enabled, forced FROM photo_usage WHERE photo_id = 'photo-0002' ORDER BY usage",
        )
        .all(),
    ).toEqual([
      { usage: 'expo', enabled: 1, forced: 0 },
      { usage: 'insta', enabled: 0, forced: 1 },
    ])
  })

  it('n’applique qu’une fois un geste renvoyé après une coupure de réseau', async () => {
    const tagLion = sortEvent({ type: 'photo.tag', photoId: 'photo-0001', tagId: 'lion' })
    await send(tagLion)
    const again = await send(tagLion, tagLion)
    expect(again.results.map((r) => r.status)).toEqual(['duplicate', 'duplicate'])
    expect(api.sqlite.prepare('SELECT count(*) AS n FROM event').get()).toEqual({ n: 1 })
  })

  it('garde l’état d’avant dans le journal, pour pouvoir annuler', async () => {
    const photoId = 'photo-0002'
    await send(
      sortEvent({ type: 'photo.rate', photoId, love: 2 }),
      sortEvent({ type: 'photo.rate', photoId, love: 4 }),
    )
    const payloads = api.sqlite
      .prepare('SELECT payload FROM event ORDER BY created_at')
      .all()
      .map((row) => JSON.parse(String(row.payload)))
    expect(payloads[0].before.love).toBeNull()
    expect(payloads[1].before.love).toBe(2)
    expect(payloads[1].love).toBe(4)
  })

  it('refuse un geste sur une photo ou un tag inconnus, sans bloquer les autres', async () => {
    const { results } = await send(
      sortEvent({ type: 'photo.tag', photoId: 'photo-9999', tagId: 'lion' }),
      sortEvent({ type: 'photo.tag', photoId: 'photo-0001', tagId: 'licorne' }),
      sortEvent({ type: 'photo.rate', photoId: 'photo-0001' }),
      sortEvent({ type: 'photo.tag', photoId: 'photo-0001', tagId: 'zebre' }),
    )
    expect(results.map((r) => [r.status, r.error])).toEqual([
      ['rejected', 'Unknown photo'],
      ['rejected', 'Unknown tag'],
      ['rejected', 'Nothing to rate'],
      ['applied', undefined],
    ])
  })

  it('refuse un geste mal formé', async () => {
    const res = await api.json('POST', '/api/events', {
      events: [{ id: 'pas-un-uuid', type: 'photo.rate', photoId: 'photo-0001', createdAt: 1, love: 9 }],
    })
    expect(res.status).toBe(400)
  })

  it('remet dans la file une photo sortie de la corbeille avant d’être triée', async () => {
    await send(sortEvent({ type: 'photo.reject', photoId: 'photo-0003' }))
    expect(photoRow('photo-0003')).toMatchObject({ status: 'rejected' })
    await send(sortEvent({ type: 'photo.restore', photoId: 'photo-0003' }))
    expect(photoRow('photo-0003')).toMatchObject({ status: 'to_sort' })
  })
})

describe('corbeille (ticket n°24)', () => {
  it('liste les photos écartées, des plus récentes aux plus anciennes, et les restaure', async () => {
    const photos = await seed(4)
    await send(
      sortEvent({ type: 'photo.reject', photoId: photos[0]?.id ?? '', createdAt: Date.UTC(2026, 10, 29, 9) }),
    )
    await send(
      sortEvent({
        type: 'photo.reject',
        photoId: photos[2]?.id ?? '',
        createdAt: Date.UTC(2026, 10, 29, 10),
      }),
    )

    const res = await api.request('/api/photos/rejected?limit=1')
    const page1 = (await res.json()) as RejectedPhotosResponse
    expect(page1.total).toBe(2)
    expect(page1.photos.map((p) => p.id)).toEqual([photos[2]?.id])
    expect(page1.photos[0]?.thumbUrl).toMatch(/^\/api\/img\/thumb\//)
    const page2 = (await (
      await api.request(`/api/photos/rejected?limit=1&before=${page1.nextBefore}`)
    ).json()) as RejectedPhotosResponse
    expect(page2.photos.map((p) => p.id)).toEqual([photos[0]?.id])

    await send(sortEvent({ type: 'photo.restore', photoId: photos[2]?.id ?? '' }))
    const after = (await (await api.request('/api/photos/rejected')).json()) as RejectedPhotosResponse
    expect(after.photos.map((p) => p.id)).toEqual([photos[0]?.id])
    expect(photoRow(photos[2]?.id ?? '')).toMatchObject({ status: 'to_sort' })
  })
})

describe('annuler une photo (ticket n°22)', () => {
  it('remet la photo à trier, sans catégorie, tags, appréciation ni usages, et garde le journal', async () => {
    await seed(2)
    const photoId = 'photo-0001'
    await send(
      sortEvent({ type: 'photo.categorize', photoId, category: 'animals' }),
      sortEvent({ type: 'photo.tag', photoId, tagId: 'lion' }),
      sortEvent({ type: 'photo.rate', photoId, love: 4, sharpness: 3 }),
      sortEvent({ type: 'photo.usage', photoId, usage: 'expo', enabled: true, forced: false }),
      sortEvent({ type: 'photo.complete', photoId }),
    )
    const { results } = await send(sortEvent({ type: 'photo.reset', photoId }))
    expect(results[0]?.status).toBe('applied')
    expect(photoRow(photoId)).toEqual({ status: 'to_sort', category: null, love: null, sharpness: null })
    expect(api.sqlite.prepare('SELECT count(*) AS n FROM photo_tag').get()).toEqual({ n: 0 })
    expect(api.sqlite.prepare('SELECT count(*) AS n FROM photo_usage').get()).toEqual({ n: 0 })
    const reset = api.sqlite.prepare("SELECT payload FROM event WHERE type = 'photo.reset'").get()
    expect(JSON.parse(String(reset?.payload)).before).toMatchObject({
      category: 'animals',
      love: 4,
      tags: ['lion'],
    })
    const next = (await (await api.request('/api/photos/next?limit=5')).json()) as NextPhotosResponse
    expect(next.photos.map((p) => p.id)).toContain(photoId)
  })

  it('annule aussi un rejet', async () => {
    await seed(1)
    await send(sortEvent({ type: 'photo.reject', photoId: 'photo-0001' }))
    await send(sortEvent({ type: 'photo.reset', photoId: 'photo-0001' }))
    expect(photoRow('photo-0001')).toMatchObject({ status: 'to_sort' })
  })

  it('reprend le palier et les points gagnés grâce à la photo annulée', async () => {
    const photos = await seed(10)
    await send(...photos.map((p) => sortEvent({ type: 'photo.tag', photoId: p.id, tagId: 'lion' })))
    expect((await (await api.request('/api/progress')).json()) as ProgressResponse).toMatchObject({
      tokens: 10,
    })

    const undo = await send(sortEvent({ type: 'photo.reset', photoId: photos[9]?.id ?? '' }))
    expect(undo.tokens).toBe(0)
    expect(undo.progress).toEqual([{ tagId: 'lion', count: 9, level: 0 }])

    // Retaguée : le palier est de nouveau franchi, et fêté.
    const again = await send(sortEvent({ type: 'photo.tag', photoId: photos[9]?.id ?? '', tagId: 'lion' }))
    expect(again.milestones).toEqual([{ kind: 'subject', tagId: 'lion', level: 1, tokens: 10 }])
  })
})

describe('progression et paliers', () => {
  it('franchit un palier à 10 photos d’un sujet, une seule fois, et donne des tokens', async () => {
    const photos = await seed(11)
    const tagLion = (p: ImportPhoto) => sortEvent({ type: 'photo.tag', photoId: p.id, tagId: 'lion' })

    const nine = await send(...photos.slice(0, 9).map(tagLion))
    expect(nine.milestones).toEqual([])
    expect(nine.progress).toEqual([{ tagId: 'lion', count: 9, level: 0 }])

    const ten = await send(tagLion(photos[9] as ImportPhoto))
    expect(ten.milestones).toEqual([{ kind: 'subject', tagId: 'lion', level: 1, tokens: 10 }])
    expect(ten.tokens).toBe(10)

    // Une photo écartée puis remise ne refait pas la fête.
    await send(sortEvent({ type: 'photo.reject', photoId: photos[0]?.id ?? '' }))
    const back = await send(sortEvent({ type: 'photo.restore', photoId: photos[0]?.id ?? '' }))
    expect(back.milestones).toEqual([])
    expect(back.tokens).toBe(10)
  })

  it('fête le palier global toutes les 50 photos triées (+25 tokens), une seule fois', async () => {
    const photos = await seed(51)
    const complete = (p: ImportPhoto) => sortEvent({ type: 'photo.complete', photoId: p.id })
    const first = await send(...photos.slice(0, 49).map(complete))
    expect(first.milestones).toEqual([])
    expect(first.sortedCount).toBe(49)

    const fifty = await send(complete(photos[49] as ImportPhoto))
    expect(fifty.milestones).toEqual([{ kind: 'global', level: 1, photos: 50, tokens: 25 }])
    expect(fifty.tokens).toBe(25)

    const more = await send(complete(photos[50] as ImportPhoto))
    expect(more.milestones).toEqual([])

    // Annuler deux photos fait redescendre sous 50 : le palier et ses points sont repris.
    await send(sortEvent({ type: 'photo.reset', photoId: photos[50]?.id ?? '' }))
    const undo = await send(sortEvent({ type: 'photo.reset', photoId: photos[49]?.id ?? '' }))
    expect(undo.tokens).toBe(0)
  })

  it('résume le tri : photos par état, sujets et tokens', async () => {
    const photos = await seed(4)
    await send(
      sortEvent({ type: 'photo.tag', photoId: photos[0]?.id ?? '', tagId: 'girafe' }),
      sortEvent({ type: 'photo.complete', photoId: photos[0]?.id ?? '' }),
      sortEvent({ type: 'photo.reject', photoId: photos[1]?.id ?? '' }),
    )
    const body = (await (await api.request('/api/progress')).json()) as ProgressResponse
    expect(body).toEqual({
      total: 4,
      toSort: 2,
      sorted: 1,
      rejected: 1,
      tokens: 0,
      subjects: [{ tagId: 'girafe', count: 1, level: 0 }],
    })
  })
})

describe('tags créés pendant le tri', () => {
  it('crée un tag, puis renvoie le même au lieu d’un doublon', async () => {
    const first = await api.json('POST', '/api/tags', { label: 'Barrière', kind: 'defect' })
    expect(first.status).toBe(201)
    const created = (await first.json()) as { tag: { id: string; isCustom: boolean } }
    expect(created.tag.isCustom).toBe(true)

    const again = await api.json('POST', '/api/tags', { label: 'barrière', kind: 'defect' })
    expect(again.status).toBe(200)
    expect(((await again.json()) as { tag: { id: string } }).tag.id).toBe(created.tag.id)
  })

  it('refuse un tag sans nom', async () => {
    expect((await api.json('POST', '/api/tags', { label: '   ' })).status).toBe(400)
  })
})
