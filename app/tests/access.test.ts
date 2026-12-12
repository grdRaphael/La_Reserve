import { sign } from 'hono/jwt'
import type { HonoJsonWebKey } from 'hono/utils/jwt/jws'
import { describe, expect, it } from 'vitest'
import { normalizeTeamDomain } from '../server/access'
import type { MeResponse } from '../shared/me'
import { createTestApi } from './fake-cloudflare'

const TEAM = 'https://equipe-test.cloudflareaccess.com'
const AUD = 'aud-de-test'

/** Une fausse équipe Access : une paire de clés de test, comme celles que publie Cloudflare. */
async function keyPair(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  const privateJwk = { ...(await crypto.subtle.exportKey('jwk', pair.privateKey)), kid, alg: 'RS256' }
  const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'RS256' }
  return { privateJwk: privateJwk as HonoJsonWebKey, publicJwk: publicJwk as HonoJsonWebKey }
}
const team = await keyPair('cle-de-test')
const stranger = await keyPair('cle-de-test')

/** L'API réglée comme en production, branchée sur la fausse équipe Access. */
function protectedApi(overrides = {}) {
  return createTestApi(
    { APP_ENV: 'production', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ...overrides },
    { getKeys: async () => [team.publicJwk] },
  )
}

type TokenOptions = { claims?: Record<string, unknown>; key?: HonoJsonWebKey; expiresIn?: number }

/** Un jeton comme ceux qu'Access ajoute aux requêtes (une personne connectée par défaut). */
async function token({ claims = {}, key = team.privateJwk, expiresIn = 3600 }: TokenOptions = {}) {
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    iss: TEAM,
    aud: [AUD],
    iat: now - 5,
    exp: now + expiresIn,
    email: 'amie@example.com',
    ...claims,
  }
  return sign(payload, key, 'RS256')
}

const withToken = async (options?: TokenOptions): Promise<RequestInit> => ({
  headers: { 'Cf-Access-Jwt-Assertion': await token(options) },
})

describe('connexion privée (Cloudflare Access, ticket n°11)', () => {
  it('laisse passer une personne connectée, qui peut importer', async () => {
    const res = await protectedApi().request('/api/me', await withToken())
    expect(res.status).toBe(200)
    expect((await res.json()) as MeResponse).toEqual({
      email: 'amie@example.com',
      canImport: true,
      demo: false,
    })
  })

  it('refuse une requête sans jeton', async () => {
    const res = await protectedApi().request('/api/photos/next')
    expect(res.status).toBe(401)
  })

  it('refuse un jeton illisible, signé par une autre clé, ou expiré', async () => {
    const api = protectedApi()
    const garbage = { headers: { 'Cf-Access-Jwt-Assertion': 'pas-un-jeton' } }
    expect((await api.request('/api/me', garbage)).status).toBe(401)
    expect((await api.request('/api/me', await withToken({ key: stranger.privateJwk }))).status).toBe(401)
    expect((await api.request('/api/me', await withToken({ expiresIn: -60 }))).status).toBe(401)
  })

  it('refuse un jeton prévu pour une autre application ou une autre équipe', async () => {
    const api = protectedApi()
    expect((await api.request('/api/me', await withToken({ claims: { aud: ['autre-app'] } }))).status).toBe(
      401,
    )
    const otherTeam = { iss: 'https://autre-equipe.cloudflareaccess.com' }
    expect((await api.request('/api/me', await withToken({ claims: otherTeam }))).status).toBe(401)
  })

  it('refuse un jeton sans adresse e-mail ni nom de service', async () => {
    const res = await protectedApi().request('/api/me', await withToken({ claims: { email: undefined } }))
    expect(res.status).toBe(401)
  })

  it("laisse le jeton de service du script importer, et rien d'autre", async () => {
    const api = protectedApi()
    const service = await withToken({ claims: { email: undefined, common_name: 'script.access' } })
    expect((await api.request('/api/photos/next', service)).status).toBe(403)
    const headers = { ...(service.headers as Record<string, string>), ...api.asImporter }
    expect((await api.request('/api/import/photos', { headers })).status).toBe(200)
  })

  it("reste fermée en production si Access n'est pas réglé, même avec la démo demandée", async () => {
    const api = createTestApi({ APP_ENV: 'production', PUBLIC_DEMO: 'true' })
    const res = await api.request('/api/me')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Access not configured' })
  })

  it('ouvre la démonstration sur la préversion, sans import', async () => {
    const api = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    const res = await api.request('/api/me')
    expect((await res.json()) as MeResponse).toEqual({ email: null, canImport: false, demo: true })
    expect((await api.request('/api/import/photos')).status).toBe(401)
  })

  it('reste fermée sur la préversion sans la démo', async () => {
    expect((await createTestApi({ APP_ENV: 'preview' }).request('/api/me')).status).toBe(503)
  })

  it("s'ouvre sur l'ordinateur, sans Access", async () => {
    const res = await createTestApi({ APP_ENV: 'local' }).request('/api/me')
    expect((await res.json()) as MeResponse).toEqual({ email: 'dev@localhost', canImport: true, demo: false })
  })

  it("renvoie vers l'accueil après la connexion", async () => {
    const res = await protectedApi().request('/api/login', await withToken())
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('/')
  })

  it("accepte l'adresse de l'équipe avec ou sans https://", () => {
    expect(normalizeTeamDomain('equipe.cloudflareaccess.com')).toBe('https://equipe.cloudflareaccess.com')
    expect(normalizeTeamDomain('https://equipe.cloudflareaccess.com/')).toBe(
      'https://equipe.cloudflareaccess.com',
    )
  })
})
