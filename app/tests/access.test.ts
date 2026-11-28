import { generateKeyPair } from 'jose'
import { describe, expect, it } from 'vitest'
import { normalizeTeamDomain } from '../server/access'
import type { MeResponse } from '../shared/me'
import { fakeEnv, signedIn, testApp } from './helpers'

describe('connexion privée (Cloudflare Access)', () => {
  it('laisse passer une personne connectée et donne son adresse', async () => {
    const res = await testApp.request('/api/me', await signedIn(), fakeEnv())
    expect(res.status).toBe(200)
    expect((await res.json()) as MeResponse).toEqual({ email: 'amie@example.com' })
  })

  it('refuse une requête sans jeton', async () => {
    const res = await testApp.request('/api/health', {}, fakeEnv())
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
  })

  it('refuse un jeton illisible', async () => {
    const init = { headers: { 'Cf-Access-Jwt-Assertion': 'pas-un-jeton' } }
    const res = await testApp.request('/api/health', init, fakeEnv())
    expect(res.status).toBe(401)
  })

  it('refuse un jeton signé avec une autre clé', async () => {
    const { privateKey: otherKey } = await generateKeyPair('RS256')
    const res = await testApp.request('/api/health', await signedIn({ key: otherKey }), fakeEnv())
    expect(res.status).toBe(401)
  })

  it('refuse un jeton prévu pour une autre application', async () => {
    const res = await testApp.request('/api/health', await signedIn({ audience: 'autre-app' }), fakeEnv())
    expect(res.status).toBe(401)
  })

  it("refuse un jeton venant d'une autre équipe", async () => {
    const issuer = 'https://autre-equipe.cloudflareaccess.com'
    const res = await testApp.request('/api/health', await signedIn({ issuer }), fakeEnv())
    expect(res.status).toBe(401)
  })

  it('refuse un jeton expiré', async () => {
    const res = await testApp.request('/api/health', await signedIn({ expiresIn: '-1m' }), fakeEnv())
    expect(res.status).toBe(401)
  })

  it('refuse un jeton sans adresse e-mail', async () => {
    const res = await testApp.request('/api/me', await signedIn({ email: null }), fakeEnv())
    expect(res.status).toBe(401)
  })

  it("reste fermée en ligne si Access n'est pas réglé", async () => {
    const env = fakeEnv({ access: false, appEnv: 'production' })
    const res = await testApp.request('/api/health', await signedIn(), env)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Access not configured' })
  })

  it("s'ouvre sur l'ordinateur en local, sans Access", async () => {
    const env = fakeEnv({ access: false, appEnv: 'local' })
    const res = await testApp.request('/api/me', {}, env)
    expect(res.status).toBe(200)
    expect((await res.json()) as MeResponse).toEqual({ email: 'dev@localhost' })
  })

  it("renvoie vers l'accueil après la connexion", async () => {
    const res = await testApp.request('/api/login', await signedIn(), fakeEnv())
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('/')
  })

  it("accepte l'adresse de l'équipe avec ou sans https://", async () => {
    expect(normalizeTeamDomain('equipe.cloudflareaccess.com')).toBe('https://equipe.cloudflareaccess.com')
    expect(normalizeTeamDomain('https://equipe.cloudflareaccess.com/')).toBe(
      'https://equipe.cloudflareaccess.com',
    )
  })
})
