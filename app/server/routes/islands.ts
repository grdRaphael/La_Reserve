import { Hono } from 'hono'
import type { AppEnv } from '../env'
import { ISLAND_ART_NAME, ISLAND_ART_PREFIX, islandsAllowed } from '../islands'

/**
 * Les illustrations de l'accueil des îles, lues dans R2 pour le seul compte admin (ticket n°78).
 * Pour les autres : 404, comme si rien n'existait.
 */
export const islandRoutes = new Hono<AppEnv>().get('/art/:name', async (c) => {
  const name = c.req.param('name')
  if (!islandsAllowed(c.get('viewer'), c.env) || !ISLAND_ART_NAME.test(name)) return c.notFound()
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
