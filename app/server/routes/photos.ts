import { and, asc, count, desc, eq, gt, inArray, isNotNull, lt } from 'drizzle-orm'
import { Hono } from 'hono'
import {
  type BurstPhotosResponse,
  type NextPhotosResponse,
  nextPhotosQuery,
  type PhotoCard,
  type RejectedPhotosResponse,
  rejectedPhotosQuery,
} from '../../shared/api'
import { aiQuota, aiSuggestionsFor } from '../aiService'
import { getDb } from '../db/client'
import { photo, photoSuggestion } from '../db/schema'
import type { AppEnv } from '../env'
import { isImageKey, signImageUrl, verifyImageLink } from '../images'
import { validate } from '../validate'

export const photoRoutes = new Hono<AppEnv>()

/** Les prochaines photos à trier, dans l'ordre tiré au hasard à l'import. */
photoRoutes.get('/next', validate('query', nextPhotosQuery), async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)

  const { limit, after } = c.req.valid('query')
  const db = getDb(c.env.DB)
  const toSort = eq(photo.status, 'to_sort')

  const [rows, [totals]] = await db.batch([
    db
      .select({
        id: photo.id,
        rank: photo.shuffleRank,
        folder: photo.folder,
        takenAt: photo.takenAt,
        width: photo.width,
        height: photo.height,
        burstId: photo.burstId,
        thumbKey: photo.thumbKey,
        displayKey: photo.displayKey,
      })
      .from(photo)
      .where(after === undefined ? toSort : and(toSort, gt(photo.shuffleRank, after)))
      .orderBy(asc(photo.shuffleRank))
      .limit(limit),
    db.select({ remaining: count() }).from(photo).where(toSort),
  ])

  const ids = rows.map((row) => row.id)
  // Rafales (ticket n°34) : combien de photos de chacune restent à trier.
  const burstIds = [...new Set(rows.flatMap((row) => (row.burstId ? [row.burstId] : [])))]
  const burstSizes =
    burstIds.length === 0
      ? []
      : await db
          .select({ burstId: photo.burstId, size: count() })
          .from(photo)
          .where(and(toSort, inArray(photo.burstId, burstIds)))
          .groupBy(photo.burstId)
  const sizeOf = new Map(burstSizes.map((row) => [row.burstId, row.size]))
  const suggestions =
    ids.length === 0
      ? []
      : await db
          .select({
            photoId: photoSuggestion.photoId,
            tagId: photoSuggestion.tagId,
            source: photoSuggestion.source,
            score: photoSuggestion.score,
          })
          .from(photoSuggestion)
          .where(inArray(photoSuggestion.photoId, ids))

  // Suggestions IA (ticket n°43) : jamais bloquantes, le tri marche sans elles.
  const [ai, quota] = c.env.AI
    ? await Promise.all([
        aiSuggestionsFor(c.env, ids).catch((error) => {
          console.error('Suggestions IA indisponibles', error)
          return {}
        }),
        aiQuota(c.env).catch(() => null),
      ])
    : [{}, null]

  const photos: PhotoCard[] = await Promise.all(
    rows.map(async ({ thumbKey, displayKey, ...row }) => ({
      ...row,
      burstSize: row.burstId ? (sizeOf.get(row.burstId) ?? 1) : 1,
      thumbUrl: await signImageUrl(thumbKey, secret),
      displayUrl: await signImageUrl(displayKey, secret),
      suggestions: suggestions
        .filter((s) => s.photoId === row.id)
        .map(({ tagId, source, score }) => ({ tagId, source, score })),
      ai: (ai as Record<string, PhotoCard['ai']>)[row.id] ?? null,
    })),
  )

  const body: NextPhotosResponse = { photos, remaining: totals?.remaining ?? 0, aiQuota: quota }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Les photos d'une rafale encore à trier (ticket n°34) : pour les comparer et garder la
 * meilleure. Dans l'ordre de prise de vue, pour suivre le mouvement de l'animal.
 */
photoRoutes.get('/burst/:burstId', async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)

  const burstId = c.req.param('burstId')
  if (burstId.length > 64) return c.json({ error: 'Not found' }, 404)
  const body: BurstPhotosResponse = { photos: await burstPhotos(getDb(c.env.DB), burstId, secret) }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Mode test (demande du 11/12) : la plus grande rafale encore à trier, pour essayer la
 * comparaison sans avoir à la chercher. Liste vide s'il n'y en a plus.
 */
photoRoutes.get('/burst', async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)

  const db = getDb(c.env.DB)
  const [biggest] = await db
    .select({ burstId: photo.burstId, size: count() })
    .from(photo)
    .where(and(eq(photo.status, 'to_sort'), isNotNull(photo.burstId)))
    .groupBy(photo.burstId)
    .orderBy(desc(count()), asc(photo.burstId))
    .limit(1)
  const photos = biggest?.burstId && biggest.size >= 2 ? await burstPhotos(db, biggest.burstId, secret) : []
  const body: BurstPhotosResponse = { photos }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/** Les photos d'une rafale encore à trier, images signées. */
export async function burstPhotos(
  db: ReturnType<typeof getDb>,
  burstId: string,
  secret: string,
): Promise<PhotoCard[]> {
  const rows = await db
    .select({
      id: photo.id,
      rank: photo.shuffleRank,
      folder: photo.folder,
      takenAt: photo.takenAt,
      width: photo.width,
      height: photo.height,
      burstId: photo.burstId,
      thumbKey: photo.thumbKey,
      displayKey: photo.displayKey,
    })
    .from(photo)
    .where(and(eq(photo.status, 'to_sort'), eq(photo.burstId, burstId)))
    .orderBy(asc(photo.takenAt), asc(photo.id))
    .limit(50)

  return Promise.all(
    rows.map(async ({ thumbKey, displayKey, ...row }) => ({
      ...row,
      burstSize: rows.length,
      thumbUrl: await signImageUrl(thumbKey, secret),
      displayUrl: await signImageUrl(displayKey, secret),
      suggestions: [],
    })),
  )
}

/** Corbeille (ticket n°24) : les photos écartées, pour les revoir et les restaurer. */
photoRoutes.get('/rejected', validate('query', rejectedPhotosQuery), async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)

  const { limit, before } = c.req.valid('query')
  const db = getDb(c.env.DB)
  const rejected = eq(photo.status, 'rejected')

  const [rows, [totals]] = await db.batch([
    db
      .select({
        id: photo.id,
        rank: photo.shuffleRank,
        folder: photo.folder,
        takenAt: photo.takenAt,
        width: photo.width,
        height: photo.height,
        burstId: photo.burstId,
        thumbKey: photo.thumbKey,
        displayKey: photo.displayKey,
        sortedAt: photo.sortedAt,
      })
      .from(photo)
      .where(before === undefined ? rejected : and(rejected, lt(photo.sortedAt, new Date(before))))
      .orderBy(desc(photo.sortedAt))
      .limit(limit),
    db.select({ total: count() }).from(photo).where(rejected),
  ])

  const photos: PhotoCard[] = await Promise.all(
    rows.map(async ({ thumbKey, displayKey, sortedAt: _sortedAt, ...row }) => ({
      ...row,
      thumbUrl: await signImageUrl(thumbKey, secret),
      displayUrl: await signImageUrl(displayKey, secret),
      suggestions: [],
    })),
  )
  const last = rows.at(-1)?.sortedAt
  const body: RejectedPhotosResponse = {
    photos,
    total: totals?.total ?? 0,
    nextBefore: rows.length === limit && last ? last.getTime() : null,
  }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

export const imageRoutes = new Hono<AppEnv>()

/** Sert une image de R2, uniquement avec un lien signé encore valable. */
imageRoutes.get('/*', async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)

  const key = decodeURIComponent(c.req.path.replace(/^\/api\/img\//, ''))
  if (!isImageKey(key)) return c.json({ error: 'Not found' }, 404)

  const exp = c.req.query('exp')
  if (!(await verifyImageLink(key, exp, c.req.query('sig'), secret))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const object = await c.env.PHOTOS.get(key, { onlyIf: c.req.raw.headers })
  if (!object) return c.json({ error: 'Not found' }, 404)

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('ETag', object.httpEtag)
  const maxAge = Math.max(0, Math.floor((Number(exp) - Date.now()) / 1000))
  headers.set('Cache-Control', `private, max-age=${maxAge}, immutable`)

  // Image déjà en cache sur le téléphone et inchangée : rien à renvoyer.
  if (!('body' in object)) return new Response(null, { status: 304, headers })
  return new Response(object.body, { headers })
})
