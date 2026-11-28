import { describe, expect, it } from 'vitest'
import { app } from '../server/app'
import type { Env } from '../server/env'
import type { HealthResponse } from '../shared/health'

/** Fausse base et faux espace photos, pour tester l'API sans Cloudflare. */
function fakeEnv({ dbUp = true, photosUp = true } = {}): Env {
  const fail = async () => {
    throw new Error('down')
  }
  return {
    APP_ENV: 'test',
    DB: {
      prepare: () => ({ first: dbUp ? async () => ({ ok: 1 }) : fail }),
    } as unknown as D1Database,
    PHOTOS: { head: photosUp ? async () => null : fail } as unknown as R2Bucket,
  }
}

describe('GET /api/health', () => {
  it('répond ok quand tout fonctionne', async () => {
    const res = await app.request('/api/health', {}, fakeEnv())
    const body = (await res.json()) as HealthResponse
    expect(res.status).toBe(200)
    expect(body).toEqual({ ok: true, env: 'test', checks: { api: true, database: true, photos: true } })
  })

  it('signale une base de données en panne', async () => {
    const res = await app.request('/api/health', {}, fakeEnv({ dbUp: false }))
    const body = (await res.json()) as HealthResponse
    expect(res.status).toBe(503)
    expect(body.ok).toBe(false)
    expect(body.checks.database).toBe(false)
    expect(body.checks.photos).toBe(true)
  })

  it('signale un espace photos en panne', async () => {
    const res = await app.request('/api/health', {}, fakeEnv({ photosUp: false }))
    const body = (await res.json()) as HealthResponse
    expect(res.status).toBe(503)
    expect(body.checks.photos).toBe(false)
  })
})

describe('routes inconnues', () => {
  it('renvoie une 404 en JSON', async () => {
    const res = await app.request('/api/nimporte-quoi', {}, fakeEnv())
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not found' })
  })
})
