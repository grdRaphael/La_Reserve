import { Hono } from 'hono'
import type { HealthResponse } from '../shared/health'
import type { MeResponse } from '../shared/me'
import { requireLogin } from './auth'
import type { AppEnv } from './env'
import { experimentsAllowed } from './experiments'
import { islandsAllowed } from './islands'
import { aiRoutes } from './routes/ai'
import { accountRoutes, authRoutes, inviteRoutes } from './routes/auth'
import { backupRoutes } from './routes/backup'
import { clientErrorRoutes } from './routes/clientErrors'
import { devRoutes } from './routes/dev'
import { eventRoutes } from './routes/events'
import { experimentRoutes } from './routes/experiments'
import { importRoutes } from './routes/import'
import { islandRoutes } from './routes/islands'
import { libraryRoutes } from './routes/library'
import { imageRoutes, photoRoutes } from './routes/photos'
import { progressRoutes } from './routes/progress'
import { settingsRoutes } from './routes/settings'
import { tagRoutes } from './routes/tags'
import { DemoReadOnlyError, readOnlyBucket } from './storageGuard'

/**
 * API de La Réserve. Toutes les routes vivent sous /api et passent par la connexion privée
 * (identifiant et mot de passe, ticket n°11, voir auth.ts). Servie par le Worker (voir worker.ts).
 */
export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api')

  app.use('*', requireLogin())
  // Garde-fou des coûts : un visiteur de la démonstration ne peut que lire l'espace photos.
  // L'import garde l'accès complet, il exige déjà sa clé.
  app.use('*', async (c, next) => {
    if (c.get('viewer')?.kind === 'demo' && !c.req.path.startsWith('/api/import/'))
      c.env = { ...c.env, PHOTOS: readOnlyBucket(c.env.PHOTOS) }
    return next()
  })
  app.route('/auth', authRoutes)
  app.route('/invites', inviteRoutes)
  app.route('/accounts', accountRoutes)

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
        ? {
            username: viewer.username,
            canImport: true,
            isAdmin: viewer.role === 'admin',
            demo: false,
            islands: islandsAllowed(viewer, c.env),
            experiments: experimentsAllowed(viewer, c.env),
          }
        : {
            username: null,
            canImport: false,
            isAdmin: false,
            demo: true,
            islands: false,
            experiments: experimentsAllowed(viewer, c.env),
          }
    return c.json(body, 200, { 'Cache-Control': 'no-store' })
  })

  app.route('/photos', photoRoutes)
  app.route('/library', libraryRoutes)
  app.route('/img', imageRoutes)
  app.route('/tags', tagRoutes)
  app.route('/events', eventRoutes)
  app.route('/progress', progressRoutes)
  app.route('/islands', islandRoutes)
  app.route('/experiments', experimentRoutes)
  app.route('/settings', settingsRoutes)
  app.route('/', backupRoutes)
  app.route('/import', importRoutes)
  app.route('/dev', devRoutes)
  app.route('/ai', aiRoutes)
  app.route('/client-errors', clientErrorRoutes)

  app.notFound((c) => c.json({ error: 'Not found' }, 404))

  app.onError((err, c) => {
    if (err instanceof DemoReadOnlyError) return c.json({ error: 'Read-only demo' }, 403)
    console.error(err)
    return c.json({ error: 'Internal error' }, 500)
  })

  return app
}

export const app = createApp()

/**
 * Le code de l'accueil des îles (dist/assets/prive-*) passe par ici avant d'être servi : le compte
 * admin le reçoit, les autres un 404 (ou 401 sans connexion). Voir run_worker_first dans wrangler.toml.
 */
export function createPrivateAssets() {
  return new Hono<AppEnv>().use('*', requireLogin()).get('*', async (c) => {
    if (!islandsAllowed(c.get('viewer'), c.env) || !c.env.ASSETS) return c.notFound()
    const file = await c.env.ASSETS.fetch(c.req.raw)
    // Un fichier disparu au déploiement suivant revient en page d'accueil HTML (mode SPA) :
    // on répond « introuvable » pour que l'app retombe sur l'accueil classique sans rien garder en cache.
    if (!file.ok || file.headers.get('Content-Type')?.startsWith('text/html')) {
      await file.body?.cancel()
      return c.notFound()
    }
    const res = new Response(file.body, file)
    res.headers.set('Cache-Control', 'private, max-age=31536000, immutable')
    return res
  })
}

export const privateAssets = createPrivateAssets()
