import { describe, expect, it } from 'vitest'
import { maxStorageBytes, StorageMeter } from '../server/storageGuard'
import { defaultWheelConfig } from '../shared/wheelConfig'
import { createTestApi, fakeR2 } from './fake-cloudflare'

const GB = 1_000_000_000
const MINUTE = 60_000

describe('garde-fou des coûts : la démonstration ne fait que lire', () => {
  const demo = () => createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })

  it('refuse d’écrire, de lister ou d’effacer dans l’espace photos', async () => {
    const api = demo()
    await api.photos.put('settings/wheel.json', new TextEncoder().encode('{}').buffer)
    const calls = [
      api.request('/api/backups/2026-12-14.json.gz', { method: 'PUT', body: 'x' }),
      api.request('/api/backups'),
      api.json('PUT', '/api/settings/wheel', { config: defaultWheelConfig() }),
      api.request('/api/settings/wheel', { method: 'DELETE' }),
    ]
    for (const res of await Promise.all(calls)) expect(res.status).toBe(403)
    expect([...api.photos.objects.keys()]).toEqual(['settings/wheel.json'])
  })

  it('laisse lire, et laisse l’import avec sa clé', async () => {
    const api = demo()
    expect((await api.request('/api/settings/wheel')).status).toBe(200)
    expect((await api.request('/api/health')).status).toBe(200)
    const put = (headers: Record<string, string>) =>
      api.request('/api/import/files/thumb/a.webp', {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'image/webp' },
        body: new Uint8Array([1]),
      })
    expect((await put({})).status).toBe(401)
    expect((await put(api.asImporter)).status).toBe(201)
  })
})

describe('garde-fou des coûts : l’import s’arrête avant la partie payante', () => {
  it('refuse l’image qui ferait dépasser la place, et ne la range pas', async () => {
    const api = createTestApi({ MAX_STORAGE_GB: '0.00000001' }) // 10 octets
    const put = (name: string, size: number) =>
      api.request(`/api/import/files/display/${name}.webp`, {
        method: 'PUT',
        headers: { ...api.asImporter, 'Content-Type': 'image/webp' },
        body: new Uint8Array(size),
      })
    expect((await put('a', 6)).status).toBe(201)
    expect((await put('b', 5)).status).toBe(507)
    expect((await put('c', 4)).status).toBe(201)
    expect([...api.photos.objects.keys()]).toEqual(['display/a.webp', 'display/c.webp'])
  })

  it('compte les images déjà là, page par page', async () => {
    const bucket = fakeR2()
    for (let i = 0; i < 2500; i++) await bucket.put(`thumb/${i}`, new ArrayBuffer(1))
    const meter = new StorageMeter()
    expect(await meter.fits(bucket, 1, 2500, 0)).toBe(true)
    expect(await meter.fits(bucket, 1, 2500, 1)).toBe(true)
    // Troisième page : le total (2 500) est complet, il ne reste plus de place.
    expect(await meter.fits(bucket, 1, 2500, 2)).toBe(false)
  })

  it('recompte au bout de dix minutes ce que d’autres instances ont ajouté', async () => {
    const bucket = fakeR2()
    const meter = new StorageMeter()
    expect(await meter.fits(bucket, 1, 10, 0)).toBe(true)
    await bucket.put('thumb/ailleurs', new ArrayBuffer(10))
    expect(await meter.fits(bucket, 1, 10, MINUTE)).toBe(true)
    expect(await meter.fits(bucket, 1, 10, 11 * MINUTE)).toBe(false)
  })

  it('garde une limite même si le réglage manque ou est abîmé', () => {
    expect(maxStorageBytes({})).toBe(7 * GB)
    expect(maxStorageBytes({ MAX_STORAGE_GB: 'beaucoup' })).toBe(7 * GB)
    expect(maxStorageBytes({ MAX_STORAGE_GB: '0.5' })).toBe(GB / 2)
  })
})

it('refuse une sauvegarde anormalement grosse', async () => {
  const res = await createTestApi().request('/api/backups/2026-12-14.json.gz', {
    method: 'PUT',
    body: new Uint8Array(20 * 1024 * 1024 + 1),
  })
  expect(res.status).toBe(413)
})
