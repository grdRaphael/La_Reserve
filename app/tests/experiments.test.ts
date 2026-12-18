import { describe, expect, it } from 'vitest'
import { SESSION_COOKIE } from '../server/auth'
import type { Env } from '../server/env'
import { hashPassword } from '../server/password'
import type { ExperimentFlags } from '../shared/experiments'
import type { MeResponse } from '../shared/me'
import { createTestApi } from './fake-cloudflare'

const PASSWORD = 'un-long-mot-de-passe'

/** La production, avec le compte admin et le compte de l'utilisatrice (membre). */
async function productionApi(overrides: Partial<Env> = {}) {
  const api = createTestApi({ APP_ENV: 'production', ...overrides })
  const { hash, salt, iterations } = await hashPassword(PASSWORD, 1000)
  const insert = api.sqlite.prepare(
    'INSERT INTO account (id, username, password_hash, password_salt, password_iterations, role) VALUES (?, ?, ?, ?, ?, ?)',
  )
  insert.run('acc-admin', 'admin', hash, salt, iterations, 'admin')
  insert.run('acc-membre', 'membre', hash, salt, iterations, 'member')
  const cookieOf = async (username: string) => {
    const res = await api.json('POST', '/api/auth/login', { username, password: PASSWORD })
    const match = (res.headers.get('Set-Cookie') ?? '').match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))
    return { Cookie: `${SESSION_COOKIE}=${match?.[1]}` }
  }
  return { ...api, admin: await cookieOf('admin'), member: await cookieOf('membre') }
}

const flags = (res: Response) => res.json() as Promise<ExperimentFlags>

describe('expérimentations (demande du 18/12)', () => {
  it('ne sont annoncées qu’au compte admin, pas au compte de l’utilisatrice', async () => {
    const api = await productionApi()
    const me = async (headers: Record<string, string>) =>
      ((await (await api.request('/api/me', { headers })).json()) as MeResponse).experiments
    expect(await me(api.admin)).toBe(true)
    expect(await me(api.member)).toBe(false)
  })

  it('sont éteintes par défaut, puis mémorisées pour le compte admin', async () => {
    const api = await productionApi()
    expect(await flags(await api.request('/api/experiments', { headers: api.admin }))).toEqual({
      refuge: false,
      simpleSort: false,
    })
    const saved = await api.request('/api/experiments', {
      method: 'PUT',
      headers: { ...api.admin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refuge: true, simpleSort: false }),
    })
    expect(saved.status).toBe(200)
    expect(await flags(await api.request('/api/experiments', { headers: api.admin }))).toEqual({
      refuge: true,
      simpleSort: false,
    })
  })

  it('restent introuvables pour le compte de l’utilisatrice et sans connexion', async () => {
    const api = await productionApi()
    expect((await api.request('/api/experiments', { headers: api.member })).status).toBe(404)
    const write = await api.request('/api/experiments', {
      method: 'PUT',
      headers: { ...api.member, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refuge: true, simpleSort: true }),
    })
    expect(write.status).toBe(404)
    expect((await api.request('/api/experiments')).status).toBe(401)
  })

  it('s’ouvrent sur la démonstration, choix gardés sur l’appareil', async () => {
    const api = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    const me = (await (await api.request('/api/me')).json()) as MeResponse
    expect(me.experiments).toBe(true)
    expect((await api.request('/api/experiments')).status).toBe(404)
  })

  it('EXPERIMENTS = « off » coupe tout, admin compris', async () => {
    const api = await productionApi({ EXPERIMENTS: 'off' })
    const me = (await (await api.request('/api/me', { headers: api.admin })).json()) as MeResponse
    expect(me.experiments).toBe(false)
    expect((await api.request('/api/experiments', { headers: api.admin })).status).toBe(404)
    const demo = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true', EXPERIMENTS: 'off' })
    expect(((await (await demo.request('/api/me')).json()) as MeResponse).experiments).toBe(false)
  })
})
