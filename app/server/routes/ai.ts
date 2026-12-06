import { Hono } from 'hono'
import { type AnalyzePhotosResponse, analyzePhotosBody } from '../../shared/api'
import { aiQuota, aiSuggestionsFor, analyzePhotos } from '../aiService'
import type { AppEnv } from '../env'
import { validate } from '../validate'

/**
 * Suggestions IA (ticket n°43). L'app demande l'analyse des prochaines photos qui ne l'ont
 * pas encore été ; la tâche planifiée avance aussi les autres en arrière-plan.
 */
export const aiRoutes = new Hono<AppEnv>()

aiRoutes.post('/analyze', validate('json', analyzePhotosBody), async (c) => {
  if (!c.env.AI) return c.json({ error: 'AI not configured' }, 503)
  const { photoIds } = c.req.valid('json')
  const { quota } = await analyzePhotos(c.env, photoIds)
  const results = await aiSuggestionsFor(c.env, photoIds).catch(() => ({}))
  const body: AnalyzePhotosResponse = { results, quota }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

aiRoutes.get('/quota', async (c) => {
  if (!c.env.AI) return c.json({ error: 'AI not configured' }, 503)
  return c.json(await aiQuota(c.env), 200, { 'Cache-Control': 'no-store' })
})
