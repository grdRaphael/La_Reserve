import { Hono } from 'hono'
import type { BurstPhotosResponse, TestBurstsResponse } from '../../shared/api'
import { getDb } from '../db/client'
import type { AppEnv } from '../env'
import { signImageUrl } from '../images'
import { burstPhotos } from './photos'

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

/** Deux photos du même dossier prises à moins de 3 s d'écart : une rafale pour le mode test. */
const TEST_BURST_GAP_MS = 3000

/**
 * Mode test (demande du 12/12) : toutes les rafales qu'on peut essayer, avec leur nombre de
 * photos (2, 3, 4…), pour choisir laquelle tester. Triées ou non : on les remet à trier au choix.
 */
devRoutes.get('/bursts', async (c) => {
  if (c.env.ENDLESS_SORT !== 'true') return c.json({ error: 'Not available' }, 404)
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)
  const db = c.env.DB
  await groupTestBursts(db)
  const { results } = await db
    .prepare(
      `select p.burst_id as burstId, count(*) as count, min(p.folder) as folder,
       min(p.taken_at) as takenAt,
       (select thumb_key from photo f where f.burst_id = p.burst_id
        order by f.taken_at, f.id limit 1) as thumbKey
       from photo p where p.burst_id is not null
       group by p.burst_id having count(*) >= 2 order by count(*), min(p.taken_at), p.burst_id`,
    )
    .all<{ burstId: string; count: number; folder: string; takenAt: string | null; thumbKey: string }>()
  const body: TestBurstsResponse = {
    bursts: await Promise.all(
      results.map(async ({ thumbKey, ...burst }) => ({
        ...burst,
        thumbUrl: await signImageUrl(thumbKey, secret),
      })),
    ),
  }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Mode test, « Photos similaires » (demandes du 11 et du 12/12) : la rafale choisie (`id`),
 * sinon la suivante après `after` dans l'ordre de prise de vue, repart à trier, pour pouvoir
 * essayer la comparaison sur des rafales différentes, même déjà triées.
 *
 * La détection de l'import ne trouve pour l'instant que le guépard : ici, les photos d'un même
 * dossier prises à moins de 3 s d'écart forment aussi une rafale de test (coucher de soleil,
 * lion qui marche…). Les rafales déjà trouvées par l'import ne sont pas touchées.
 */
devRoutes.post('/burst', async (c) => {
  if (c.env.ENDLESS_SORT !== 'true') return c.json({ error: 'Not available' }, 404)
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)
  const db = c.env.DB
  const after = c.req.query('after') ?? ''
  const chosen = c.req.query('id')

  await groupTestBursts(db)
  const { results: bursts } = await db
    .prepare(
      `select burst_id as burstId from photo where burst_id is not null
       group by burst_id having count(*) >= 2 order by min(taken_at), burst_id`,
    )
    .all<{ burstId: string }>()
  const position = bursts.findIndex((burst) => burst.burstId === after)
  const next = chosen
    ? bursts.find((burst) => burst.burstId === chosen)
    : bursts[(position + 1) % Math.max(1, bursts.length)]
  if (!next) {
    const empty: BurstPhotosResponse = { photos: [] }
    return c.json(empty, 200, { 'Cache-Control': 'no-store' })
  }

  const members = 'select id from photo where burst_id = ?1'
  await db.batch([
    db
      .prepare(
        `update photo set status = 'to_sort', category = null, love = null, sharpness = null,
         sorted_at = null, updated_at = ?2 where burst_id = ?1`,
      )
      .bind(next.burstId, Date.now()),
    db.prepare(`delete from photo_tag where photo_id in (${members})`).bind(next.burstId),
    db.prepare(`delete from photo_usage where photo_id in (${members})`).bind(next.burstId),
  ])
  const body: BurstPhotosResponse = { photos: await burstPhotos(getDb(db), next.burstId, secret) }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/** Regroupe en rafales de test les photos sans rafale prises à moins de 3 s d'écart. */
async function groupTestBursts(db: D1Database): Promise<void> {
  const { results: rows } = await db
    .prepare(
      `select id, folder, taken_at as takenAt, burst_id as burstId from photo
       where taken_at is not null order by folder, taken_at, id`,
    )
    .all<{ id: string; folder: string; takenAt: string; burstId: string | null }>()
  const groups: (typeof rows)[] = []
  let previous: (typeof rows)[number] | null = null
  for (const row of rows) {
    const close =
      previous !== null &&
      previous.folder === row.folder &&
      Date.parse(row.takenAt) - Date.parse(previous.takenAt) <= TEST_BURST_GAP_MS
    if (close) groups.at(-1)?.push(row)
    else groups.push([row])
    previous = row
  }
  const updates = groups
    .filter((group) => group.length >= 2 && group.every((row) => row.burstId === null))
    .flatMap((group) =>
      group.map((row) =>
        db.prepare('update photo set burst_id = ?1 where id = ?2').bind(group[0]?.id, row.id),
      ),
    )
  if (updates.length > 0) await db.batch(updates)
}
