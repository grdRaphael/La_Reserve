import { Hono } from 'hono'
import { experimentFlags, NO_EXPERIMENTS } from '../../shared/experiments'
import type { AppEnv } from '../env'
import { experimentsAllowed, experimentsKey } from '../experiments'
import { validate } from '../validate'

/**
 * Les choix « Expérimentations » d'un compte (demande du 18/12), qui le suivent de l'iPhone à
 * l'ordinateur. La démonstration n'a pas de compte : ses choix restent sur l'appareil.
 * Pour tout autre compte : 404, comme si rien n'existait.
 */
export const experimentRoutes = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    const viewer = c.get('viewer')
    if (!experimentsAllowed(viewer, c.env) || viewer.kind !== 'member') return c.notFound()
    await next()
  })
  .get('/', async (c) => {
    const viewer = c.get('viewer')
    const key = experimentsKey(viewer.kind === 'member' ? viewer.username : '')
    const stored = await c.env.PHOTOS.get(key)
    let flags = NO_EXPERIMENTS
    if (stored && 'body' in stored && stored.body) {
      const parsed = experimentFlags.safeParse(await new Response(stored.body).json().catch(() => null))
      if (parsed.success) flags = parsed.data
    }
    return c.json(flags, 200, { 'Cache-Control': 'no-store' })
  })
  .put('/', validate('json', experimentFlags), async (c) => {
    const viewer = c.get('viewer')
    const flags = c.req.valid('json')
    await c.env.PHOTOS.put(
      experimentsKey(viewer.kind === 'member' ? viewer.username : ''),
      new TextEncoder().encode(JSON.stringify(flags)),
      { httpMetadata: { contentType: 'application/json' } },
    )
    return c.json(flags, 200, { 'Cache-Control': 'no-store' })
  })
