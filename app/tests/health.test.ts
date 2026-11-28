import { describe, expect, it } from 'vitest'
import type { HealthResponse } from '../shared/health'
import { fakeEnv, signedIn, testApp } from './helpers'

describe('GET /api/health', () => {
  it('répond ok quand tout fonctionne', async () => {
    const res = await testApp.request('/api/health', await signedIn(), fakeEnv())
    const body = (await res.json()) as HealthResponse
    expect(res.status).toBe(200)
    expect(body).toEqual({ ok: true, env: 'test', checks: { api: true, database: true, photos: true } })
  })

  it('signale une base de données en panne', async () => {
    const res = await testApp.request('/api/health', await signedIn(), fakeEnv({ dbUp: false }))
    const body = (await res.json()) as HealthResponse
    expect(res.status).toBe(503)
    expect(body.ok).toBe(false)
    expect(body.checks.database).toBe(false)
    expect(body.checks.photos).toBe(true)
  })

  it('signale un espace photos en panne', async () => {
    const res = await testApp.request('/api/health', await signedIn(), fakeEnv({ photosUp: false }))
    const body = (await res.json()) as HealthResponse
    expect(res.status).toBe(503)
    expect(body.checks.photos).toBe(false)
  })
})

describe('routes inconnues', () => {
  it('renvoie une 404 en JSON', async () => {
    const res = await testApp.request('/api/nimporte-quoi', await signedIn(), fakeEnv())
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not found' })
  })
})
