import { Hono } from 'hono'
import type { HealthResponse } from '../shared/health'
import type { AppEnv } from './env'
import { aiRoutes } from './routes/ai'
import { backupRoutes } from './routes/backup'
import { devRoutes } from './routes/dev'
import { eventRoutes } from './routes/events'
import { importRoutes } from './routes/import'
import { imageRoutes, photoRoutes } from './routes/photos'
import { progressRoutes } from './routes/progress'
import { settingsRoutes } from './routes/settings'
import { tagRoutes } from './routes/tags'

/**
 * API de La Réserve. Toutes les routes vivent sous /api. Servie par le Worker (voir worker.ts).
 * La connexion privée (Cloudflare Access, ticket n°11) protégera toutes ces routes.
 */
export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api')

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

  app.route('/photos', photoRoutes)
  app.route('/img', imageRoutes)
  app.route('/tags', tagRoutes)
  app.route('/events', eventRoutes)
  app.route('/progress', progressRoutes)
  app.route('/settings', settingsRoutes)
  app.route('/', backupRoutes)
  app.route('/import', importRoutes)
  app.route('/dev', devRoutes)
  app.route('/ai', aiRoutes)

  app.notFound((c) => c.json({ error: 'Not found' }, 404))

  app.onError((err, c) => {
    console.error(err)
    return c.json({ error: 'Internal error' }, 500)
  })

  return app
}

export const app = createApp()
