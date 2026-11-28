import { Hono } from 'hono'
import type { HealthResponse } from '../shared/health'
import type { MeResponse } from '../shared/me'
import { type AccessVariables, type KeySetProvider, remoteKeySet, requireAccess } from './access'
import type { Env } from './env'

type AppOptions = {
  /** Clés de vérification des jetons Access (remplacées par de fausses clés dans les tests). */
  getKeySet?: KeySetProvider
}

/**
 * API de La Réserve. Toutes les routes vivent sous /api et passent par la vérification
 * Cloudflare Access. Servie par le Worker (voir worker.ts).
 */
export function createApp({ getKeySet = remoteKeySet }: AppOptions = {}) {
  const app = new Hono<{ Bindings: Env; Variables: AccessVariables }>().basePath('/api')

  app.use('*', requireAccess(getKeySet))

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

  /** La personne connectée. */
  app.get('/me', (c) => {
    const body: MeResponse = { email: c.get('user').email }
    return c.json(body, 200, { 'Cache-Control': 'no-store' })
  })

  /**
   * Point d'entrée de la connexion. L'app y envoie le navigateur quand la session Access
   * a expiré : la page passe alors par l'écran de connexion d'Access (le service worker
   * ne sert jamais /api depuis son cache), puis revient ici, et on renvoie vers l'accueil.
   */
  app.get('/login', (c) => c.redirect('/', 302))

  app.notFound((c) => c.json({ error: 'Not found' }, 404))

  app.onError((err, c) => {
    console.error(err)
    return c.json({ error: 'Internal error' }, 500)
  })

  return app
}

export const app = createApp()
