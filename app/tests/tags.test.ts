import { beforeEach, describe, expect, it } from 'vitest'
import type { EventsResponse, SortEvent, TagDto, TagsResponse } from '../shared/api'
import { createTestApi } from './fake-cloudflare'

type Api = ReturnType<typeof createTestApi>
let api: Api

async function create(label: string, kind = 'defect'): Promise<TagDto> {
  const res = await api.json('POST', '/api/tags', { label, kind })
  return ((await res.json()) as { tag: TagDto }).tag
}

async function tags(all = false): Promise<TagDto[]> {
  return ((await (await api.request(all ? '/api/tags?tous=1' : '/api/tags')).json()) as TagsResponse).tags
}

let eventCounter = 0
async function tagPhoto(photoId: string, tagId: string) {
  eventCounter += 1
  const event = {
    id: `00000000-0000-4000-9000-${String(eventCounter).padStart(12, '0')}`,
    type: 'photo.tag',
    photoId,
    tagId,
    createdAt: Date.now(),
  } as SortEvent
  const res = await api.json('POST', '/api/events', { events: [event] })
  return (await res.json()) as EventsResponse
}

beforeEach(async () => {
  api = createTestApi()
  const photos = [1, 2, 3].map((n) => ({
    id: `photo-000${n}`,
    sourcePath: `dossier/IMG_${n}`,
    sourceFormat: 'JPG',
    folder: 'dossier',
    width: 6000,
    height: 4000,
    thumbKey: `thumb/p${n}.webp`,
    displayKey: `display/p${n}.webp`,
  }))
  await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
})

describe('tags créés pendant le tri (ticket n°21)', () => {
  it('donne une couleur d’office et compte les photos de chaque tag', async () => {
    const barriere = await create('Barrière')
    expect(barriere.color).toMatch(/^#[0-9A-F]{6}$/i)
    expect(barriere.isCustom).toBe(true)
    await tagPhoto('photo-0001', barriere.id)
    await tagPhoto('photo-0002', barriere.id)
    expect((await tags()).find((t) => t.id === barriere.id)?.photoCount).toBe(2)
  })

  it('renomme un tag : toutes ses photos suivent', async () => {
    const tag = await create('Grilage')
    await tagPhoto('photo-0001', tag.id)
    const res = await api.json('PATCH', `/api/tags/${tag.id}`, { label: 'Grillage' })
    expect(res.status).toBe(200)
    const renamed = (await tags()).find((t) => t.id === tag.id)
    expect(renamed).toMatchObject({ label: 'Grillage', photoCount: 1 })
  })

  it('refuse un nouveau nom déjà pris par un autre tag du même type', async () => {
    await create('Barrière')
    const other = await create('Grillage')
    const res = await api.json('PATCH', `/api/tags/${other.id}`, { label: 'barrière' })
    expect(res.status).toBe(409)
  })

  it('fusionne « Grillage » dans « Barrière » : les photos passent à Barrière, sans doublon', async () => {
    const barriere = await create('Barrière')
    const grillage = await create('Grillage')
    await tagPhoto('photo-0001', barriere.id)
    await tagPhoto('photo-0001', grillage.id) // déjà les deux : pas de doublon après fusion
    await tagPhoto('photo-0002', grillage.id)

    const res = await api.json('POST', `/api/tags/${grillage.id}/merge`, { into: barriere.id })
    expect(res.status).toBe(200)
    const all = await tags(true)
    expect(all.find((t) => t.id === grillage.id)).toBeUndefined()
    expect(all.find((t) => t.id === barriere.id)?.photoCount).toBe(2)
  })

  it('ne fusionne ni ne supprime un sujet de la liste de départ (il reviendrait à l’import)', async () => {
    await api.json('POST', '/api/import/catalog', {}, api.asImporter)
    const custom = await create('Barrière')
    expect((await api.json('POST', '/api/tags/lion/merge', { into: custom.id })).status).toBe(400)
    expect((await api.request('/api/tags/lion', { method: 'DELETE' })).status).toBe(400)
  })

  it('masque un tag sans le perdre, et le réaffiche si on le recrée', async () => {
    const tag = await create('Contre-jour')
    await api.json('PATCH', `/api/tags/${tag.id}`, { hidden: true })
    expect((await tags()).some((t) => t.id === tag.id)).toBe(false)
    expect((await tags(true)).find((t) => t.id === tag.id)?.hidden).toBe(true)
    const again = await create('contre-jour')
    expect(again).toMatchObject({ id: tag.id, hidden: false })
  })

  it('supprime un tag créé dans l’app : les photos restent, elles perdent juste ce tag', async () => {
    const tag = await create('Flou de bougé')
    await tagPhoto('photo-0003', tag.id)
    const res = await api.request(`/api/tags/${tag.id}`, { method: 'DELETE' })
    expect(await res.json()).toEqual({ deleted: tag.id, photos: 1 })
    expect(api.sqlite.prepare('SELECT count(*) AS n FROM photo').get()).toEqual({ n: 3 })
    expect(api.sqlite.prepare('SELECT count(*) AS n FROM photo_tag').get()).toEqual({ n: 0 })
  })

  it('change le type d’un tag (libre → défaut)', async () => {
    const tag = await create('Brume', 'free')
    await api.json('PATCH', `/api/tags/${tag.id}`, { kind: 'mood' })
    expect((await tags()).find((t) => t.id === tag.id)?.kind).toBe('mood')
  })
})
