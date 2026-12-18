import { Hono } from 'hono'
import { DEFAULT_ISLAND_LOOK, islandLook } from '../../shared/islandLook'
import type { AppEnv } from '../env'
import { ISLAND_ART_NAME, ISLAND_ART_PREFIX, islandLookKey, islandsAllowed } from '../islands'
import { validate } from '../validate'

/**
 * L'accueil des îles, pour le seul compte admin (ticket n°78) : ses illustrations, lues dans R2,
 * et son apparence (le ciel, les rochers, la taille des îles), qui suit le compte d'un appareil à
 * l'autre. Pour les autres : 404, comme si rien n'existait.
 */
export const islandRoutes = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    if (!islandsAllowed(c.get('viewer'), c.env)) return c.notFound()
    await next()
  })
  .get('/art/:name', async (c) => {
    const name = c.req.param('name')
    if (!ISLAND_ART_NAME.test(name)) return c.notFound()
    const object = await c.env.PHOTOS.get(ISLAND_ART_PREFIX + name)
    if (!object) return c.notFound()
    return new Response(object.body, {
      headers: {
        'Content-Type': name.endsWith('.svg') ? 'image/svg+xml' : 'image/webp',
        // Gardée sur l'appareil, jamais par un cache partagé.
        'Cache-Control': 'private, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
        ETag: object.httpEtag,
      },
    })
  })
  .get('/look', async (c) => {
    const viewer = c.get('viewer')
    const stored = await c.env.PHOTOS.get(islandLookKey(viewer.kind === 'member' ? viewer.username : ''))
    let look = DEFAULT_ISLAND_LOOK
    if (stored && 'body' in stored && stored.body) {
      const parsed = islandLook.safeParse(await new Response(stored.body).json().catch(() => null))
      if (parsed.success) look = parsed.data
    }
    return c.json(look, 200, { 'Cache-Control': 'no-store' })
  })
  .put('/look', validate('json', islandLook), async (c) => {
    const viewer = c.get('viewer')
    const look = c.req.valid('json')
    await c.env.PHOTOS.put(
      islandLookKey(viewer.kind === 'member' ? viewer.username : ''),
      new TextEncoder().encode(JSON.stringify(look)),
      { httpMetadata: { contentType: 'application/json' } },
    )
    return c.json(look, 200, { 'Cache-Control': 'no-store' })
  })
