import { describe, expect, it } from 'vitest'
import { createPrivateAssets } from '../server/app'
import { SESSION_COOKIE } from '../server/auth'
import type { Env } from '../server/env'
import { hashPassword } from '../server/password'
import { DEFAULT_ISLAND_LOOK, type IslandLook } from '../shared/islandLook'
import type { MeResponse } from '../shared/me'
import { createTestApi } from './fake-cloudflare'

const PASSWORD = 'un-long-mot-de-passe'
const ART = 'prive/iles/08-Le-refuge-du-baobab.webp'

/** La production, avec un compte admin et un compte membre, et une illustration dans R2. */
async function productionApi(overrides: Partial<Env> = {}) {
  const api = createTestApi({ APP_ENV: 'production', ...overrides })
  const { hash, salt, iterations } = await hashPassword(PASSWORD, 1000)
  const insert = api.sqlite.prepare(
    'INSERT INTO account (id, username, password_hash, password_salt, password_iterations, role) VALUES (?, ?, ?, ?, ?, ?)',
  )
  insert.run('acc-admin', 'admin', hash, salt, iterations, 'admin')
  insert.run('acc-membre', 'membre', hash, salt, iterations, 'member')
  await api.photos.put(ART, new TextEncoder().encode('webp').buffer as ArrayBuffer, {
    httpMetadata: { contentType: 'image/webp' },
  })
  const cookieOf = async (username: string) => {
    const res = await api.json('POST', '/api/auth/login', { username, password: PASSWORD })
    const match = (res.headers.get('Set-Cookie') ?? '').match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))
    return { Cookie: `${SESSION_COOKIE}=${match?.[1]}` }
  }
  return { ...api, admin: await cookieOf('admin'), member: await cookieOf('membre') }
}

const art = '/api/islands/art/08-Le-refuge-du-baobab.webp'

describe('accueil des îles, en essai privé pour le compte admin (ticket n°78)', () => {
  it('n’est annoncé qu’au compte admin', async () => {
    const api = await productionApi()
    const me = async (headers: Record<string, string>) =>
      ((await (await api.request('/api/me', { headers })).json()) as MeResponse).islands
    expect(await me(api.admin)).toBe(true)
    expect(await me(api.member)).toBe(false)
  })

  it('sert les illustrations au compte admin seulement', async () => {
    const api = await productionApi()
    const forAdmin = await api.request(art, { headers: api.admin })
    expect(forAdmin.status).toBe(200)
    expect(forAdmin.headers.get('Content-Type')).toBe('image/webp')
    expect(forAdmin.headers.get('Cache-Control')).toContain('private')
    expect((await api.request(art, { headers: api.member })).status).toBe(404)
    expect((await api.request(art)).status).toBe(401)
  })

  it('reste fermé dans la démonstration et refuse les noms inattendus', async () => {
    const demo = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    await demo.photos.put(ART, new ArrayBuffer(4), { httpMetadata: { contentType: 'image/webp' } })
    expect((await demo.request(art)).status).toBe(404)
    expect(((await (await demo.request('/api/me')).json()) as MeResponse).islands).toBe(false)

    const api = await productionApi()
    expect((await api.request('/api/islands/art/..%2Fphoto.webp', { headers: api.admin })).status).toBe(404)
    expect((await api.request('/api/islands/art/photo.jpg', { headers: api.admin })).status).toBe(404)
  })

  it('se coupe pour tout le monde avec ISLANDS = off (retour en arrière)', async () => {
    const api = await productionApi({ ISLANDS: 'off' })
    const me = (await (await api.request('/api/me', { headers: api.admin })).json()) as MeResponse
    expect(me.islands).toBe(false)
    expect((await api.request(art, { headers: api.admin })).status).toBe(404)
  })

  it('garde l’apparence de l’accueil sur le compte admin seulement', async () => {
    const api = await productionApi()
    const look = async (headers: Record<string, string>) =>
      (await (await api.request('/api/islands/look', { headers })).json()) as IslandLook
    expect(await look(api.admin)).toEqual(DEFAULT_ISLAND_LOOK)
    expect(DEFAULT_ISLAND_LOOK.sky).toBe('archipel')

    const chosen = {
      ...DEFAULT_ISLAND_LOOK,
      sky: 'lilas',
      sizes: { ...DEFAULT_ISLAND_LOOK.sizes, pousse: 133 },
    }
    const put = await api.json('PUT', '/api/islands/look', chosen, api.admin)
    expect(put.status).toBe(200)
    expect(await look(api.admin)).toEqual(chosen)

    expect((await api.json('PUT', '/api/islands/look', { sky: 'rose' }, api.admin)).status).toBe(400)
    expect((await api.request('/api/islands/look', { headers: api.member })).status).toBe(404)
    expect((await api.json('PUT', '/api/islands/look', chosen, api.member)).status).toBe(404)
    const demo = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    expect((await demo.request('/api/islands/look')).status).toBe(404)
  })

  it('ne sert le code de l’accueil des îles qu’au compte admin', async () => {
    const api = await productionApi()
    const served: string[] = []
    const ASSETS = {
      fetch: async (request: Request) => {
        const path = new URL(request.url).pathname
        served.push(path)
        if (path.includes('ancien'))
          return new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })
        return new Response('code', {
          headers: { 'Content-Type': 'text/javascript', 'Cache-Control': 'public, max-age=0' },
        })
      },
    } as unknown as Fetcher
    const env = { ...api.env, ASSETS }
    const assets = createPrivateAssets()
    const file = 'http://localhost/assets/prive-iles-abc123.js'

    const forAdmin = await assets.request(file, { headers: api.admin }, env)
    expect(forAdmin.status).toBe(200)
    expect(forAdmin.headers.get('Cache-Control')).toContain('private')
    expect((await assets.request(file, { headers: api.member }, env)).status).toBe(404)
    expect((await assets.request(file, {}, env)).status).toBe(401)
    expect(served).toEqual(['/assets/prive-iles-abc123.js'])

    // Un ancien fichier disparu au déploiement suivant : introuvable, pas la page d'accueil gardée un an.
    const gone = await assets.request(
      'http://localhost/assets/prive-iles-ancien.js',
      { headers: api.admin },
      env,
    )
    expect(gone.status).toBe(404)
    expect(gone.headers.get('Cache-Control') ?? '').not.toContain('immutable')
  })
})
