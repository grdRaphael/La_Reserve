import { Hono } from 'hono'
import {
  defaultWheelConfig,
  saveWheelBody,
  type WheelConfigResponse,
  wheelConfigSchema,
} from '../../shared/wheelConfig'
import type { AppEnv } from '../env'
import { validate } from '../validate'

/**
 * Réglages de l'app (ticket n°30, « Ma roue », demande du 05/12). La roue réglée est un
 * petit fichier JSON dans l'espace R2 : elle suit l'iPhone comme l'ordinateur, sans
 * nouvelle table dans la base.
 */
export const settingsRoutes = new Hono<AppEnv>()

export const WHEEL_KEY = 'settings/wheel.json'

settingsRoutes.get('/wheel', async (c) => {
  const stored = await c.env.PHOTOS.get(WHEEL_KEY)
  let body: WheelConfigResponse = { config: defaultWheelConfig(), custom: false }
  if (stored && 'body' in stored && stored.body) {
    const parsed = wheelConfigSchema.safeParse(await new Response(stored.body).json().catch(() => null))
    // Un fichier abîmé ne bloque pas le tri : on repart de la roue de départ.
    if (parsed.success) body = { config: parsed.data, custom: true }
  }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

settingsRoutes.put('/wheel', validate('json', saveWheelBody), async (c) => {
  const { config } = c.req.valid('json')
  await c.env.PHOTOS.put(WHEEL_KEY, new TextEncoder().encode(JSON.stringify(config)), {
    httpMetadata: { contentType: 'application/json' },
  })
  const body: WheelConfigResponse = { config, custom: true }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/** Revenir à la roue de départ. */
settingsRoutes.delete('/wheel', async (c) => {
  await c.env.PHOTOS.delete(WHEEL_KEY)
  const body: WheelConfigResponse = { config: defaultWheelConfig(), custom: false }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})
