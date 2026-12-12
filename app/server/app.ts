import { Hono } from 'hono'
import type { HealthResponse } from '../shared/health'
import type { MeResponse } from '../shared/me'
import { type KeyProvider, remoteKeys, requireAccess } from './access'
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
 * API de La Réserve. Toutes les routes vivent sous /api et passent par la connexion privée
 * (Cloudflare Access, ticket n°11, voir access.ts). Servie par le Worker (voir worker.ts).
 * `getKeys` : les clés qui vérifient les jetons Access (de fausses clés dans les tests).
 */
export function createApp({ getKeys = remoteKeys }: { getKeys?: KeyProvider } = {}) {
  const app = new Hono<AppEnv>().basePath('/api')

  app.use('*', requireAccess(getKeys))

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

  /** Qui est connecté, et ce qu'il peut faire (seuls les comptes importeront depuis l'app). */
  app.get('/me', (c) => {
    const viewer = c.get('viewer')
    const body: MeResponse =
      viewer.kind === 'member'
        ? { email: viewer.email, canImport: true, demo: false }
        : { email: null, canImport: false, demo: viewer.kind === 'demo' }
    return c.json(body, 200, { 'Cache-Control': 'no-store' })
  })

  /**
   * Point d'entrée de la connexion. L'app y envoie le navigateur quand la session Access a
   * expiré : la page passe par l'écran du code reçu par e-mail (le service worker ne sert jamais
   * /api depuis son cache), puis revient ici, et on renvoie vers l'accueil.
   */
  app.get('/login', (c) => c.redirect('/', 302))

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
