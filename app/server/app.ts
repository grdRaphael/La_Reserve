import { Hono } from 'hono'
import type { HealthResponse } from '../shared/health'
import type { Env } from './env'

/**
 * API de La Réserve. Toutes les routes vivent sous /api.
 * Servie par Cloudflare Pages Functions (voir functions/api/[[route]].ts).
 */
export const app = new Hono<{ Bindings: Env }>().basePath('/api')

/** Vérifie que l'API, la base de données et l'espace photos répondent. */
app.get('/health', async (c) => {
  const checks: HealthResponse['checks'] = { api: true, database: false, photos: false }

  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first()
    checks.database = true
  } catch {
    // la base ne répond pas : checks.database reste à false
  }

  try {
    await c.env.PHOTOS.head('__health__')
    checks.photos = true
  } catch {
    // l'espace photos ne répond pas : checks.photos reste à false
  }

  const body: HealthResponse = {
    ok: Object.values(checks).every(Boolean),
    env: c.env.APP_ENV ?? 'local',
    checks,
  }
  return c.json(body, body.ok ? 200 : 503, { 'Cache-Control': 'no-store' })
})

app.notFound((c) => c.json({ error: 'Not found' }, 404))

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'Internal error' }, 500)
})
