import { Hono } from 'hono'
import type { AppEnv } from '../env'

/**
 * Tri infini, pour la phase de test (demande du 04/12) : quand toutes les photos sont
 * triées, l'app appelle cette route et tout repart à trier, en boucle. Elle n'existe que si
 * la variable ENDLESS_SORT vaut « true » (préversion et ordinateur, jamais en production) :
 * à retirer avant la vraie utilisation de l'app.
 *
 * Les photos redeviennent « à trier » (catégorie, sujets, tags, appréciation et usages
 * effacés) et les paliers repartent de zéro pour pouvoir être fêtés de nouveau. Le journal
 * des gestes, les tokens et les tags créés sont gardés.
 */
export const devRoutes = new Hono<AppEnv>()

devRoutes.post('/recycle', async (c) => {
  if (c.env.ENDLESS_SORT !== 'true') return c.json({ error: 'Not available' }, 404)
  const now = Date.now()
  const db = c.env.DB
  const results = await db.batch([
    db
      .prepare(
        `update photo set status = 'to_sort', category = null, love = null, sharpness = null,
         sorted_at = null, updated_at = ?1 where status != 'to_sort'`,
      )
      .bind(now),
    db.prepare('delete from photo_tag'),
    db.prepare('delete from photo_usage'),
    db.prepare('update progress set level = 0, updated_at = ?1').bind(now),
    db.prepare('update game_state set global_level = 0, updated_at = ?1').bind(now),
  ])
  return c.json({ recycled: results[0]?.meta.changes ?? 0 }, 200, { 'Cache-Control': 'no-store' })
})
