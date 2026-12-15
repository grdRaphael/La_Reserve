import { inArray, isNotNull, sql } from 'drizzle-orm'
import { type Context, Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import {
  type ImportKnownResponse,
  type ImportPhotosResponse,
  type ImportRegroupResponse,
  importPhotosBody,
} from '../../shared/api'
import { SUBJECTS, subjectsFromFolder } from '../../shared/catalog'
import { asBatch, getDb, type Statement } from '../db/client'
import { photo, photoSuggestion, tag } from '../db/schema'
import type { AppEnv } from '../env'
import { regroup } from '../groups'
import { isImageKey } from '../images'
import { maxStorageBytes, storageMeter } from '../storageGuard'
import { validate } from '../validate'
import { restoreRoutes } from './backup'

const IMAGE_TYPES = ['image/webp', 'image/avif', 'image/jpeg']
const MAX_IMAGE_BYTES = 50 * 1024 * 1024

/** Compare deux secrets sans laisser deviner, par le temps de réponse, combien de caractères sont bons. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ])
  const bytesA = new Uint8Array(hashA)
  const bytesB = new Uint8Array(hashB)
  let diff = 0
  for (let i = 0; i < bytesA.length; i++) diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0)
  return diff === 0
}

/** Le script d'import, qui connaît IMPORT_TOKEN. */
async function hasImportToken(c: Context<AppEnv>): Promise<boolean> {
  const token = c.env.IMPORT_TOKEN
  if (!token) return false
  const header = c.req.header('Authorization') ?? ''
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
  return Boolean(given) && (await sameSecret(given, token))
}

/**
 * Envoyer des photos : le script avec sa clé, ou un compte connecté depuis l'app sur
 * l'ordinateur (ticket n°14). Jamais la démonstration publique.
 */
const requireImporter = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('viewer')?.kind === 'member') return next()
  if (await hasImportToken(c)) return next()
  if (!c.env.IMPORT_TOKEN && c.req.header('Authorization'))
    return c.json({ error: 'Import not configured' }, 503)
  return c.json({ error: 'Unauthorized' }, 401)
})

/** Tout effacer puis restaurer une sauvegarde : seulement le script, avec sa clé. */
const requireImportToken = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.env.IMPORT_TOKEN) return c.json({ error: 'Import not configured' }, 503)
  if (!(await hasImportToken(c))) return c.json({ error: 'Unauthorized' }, 401)
  return next()
})

/** Rang aléatoire : l'ordre dans lequel la photo passera au tri. */
function randomRank(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0
}

export const importRoutes = new Hono<AppEnv>()

/** Restauration d'une sauvegarde (ticket n°27), réservée au script sur l'ordinateur. */
importRoutes.use('/restore/*', requireImportToken)
importRoutes.route('/restore', restoreRoutes)
importRoutes.use('*', requireImporter)

/** Met à jour les sujets de la liste de départ (à appeler au début de chaque import). */
importRoutes.post('/catalog', async (c) => {
  const db = getDb(c.env.DB)
  const statements = SUBJECTS.map((subject, index) =>
    db
      .insert(tag)
      .values({ ...subject, kind: 'subject', sortOrder: index })
      .onConflictDoUpdate({
        target: tag.id,
        set: {
          category: subject.category,
          label: subject.label,
          color: subject.color,
          emoji: subject.emoji,
          sortOrder: index,
        },
      }),
  )
  await db.batch(asBatch(statements))
  return c.json({ subjects: SUBJECTS.length }, 200)
})

/** Photos déjà en ligne : le script ne renvoie que les nouvelles. */
importRoutes.get('/photos', async (c) => {
  const rows = await getDb(c.env.DB)
    .select({ id: photo.id, sourcePath: photo.sourcePath, hasHd: isNotNull(photo.hdKey) })
    .from(photo)
  const body: ImportKnownResponse = { photos: rows.map((row) => ({ ...row, hasHd: Boolean(row.hasHd) })) }
  return c.json(body, 200)
})

/**
 * Crée ou met à jour les fiches des photos (100 au plus par appel). Une photo déjà
 * importée garde son rang, son état et tout ce qui a été trié : seules les informations
 * du fichier sont mises à jour. Les sujets lus dans le nom du dossier deviennent des suggestions.
 */
importRoutes.post('/photos', validate('json', importPhotosBody), async (c) => {
  const { photos } = c.req.valid('json')
  const db = getDb(c.env.DB)

  const ids = photos.map((p) => p.id)
  const [existing, knownTags] = await db.batch([
    db.select({ id: photo.id }).from(photo).where(inArray(photo.id, ids)),
    db.select({ id: tag.id }).from(tag),
  ])
  const existingIds = new Set(existing.map((row) => row.id))
  const tagIds = new Set(knownTags.map((row) => row.id))

  const statements: Statement[] = []
  for (const { burstId: _burstId, ...p } of photos) {
    // Le groupe (rafale ou série) est décidé ici, plus bas, et plus par l'import.
    const { id: _id, sourcePath: _sourcePath, ...fileInfo } = p
    statements.push(
      db
        .insert(photo)
        .values({ ...p, shuffleRank: randomRank() })
        .onConflictDoUpdate({ target: photo.id, set: { ...fileInfo, updatedAt: sql`(unixepoch() * 1000)` } }),
    )
    const suggested = subjectsFromFolder(p.folder).filter((tagId) => tagIds.has(tagId))
    if (suggested.length > 0) {
      statements.push(
        db
          .insert(photoSuggestion)
          .values(suggested.map((tagId) => ({ photoId: p.id, tagId, source: 'folder' as const })))
          .onConflictDoNothing(),
      )
    }
  }
  await db.batch(asBatch(statements))
  await regroup(c.env.DB, [...new Set(photos.map((p) => p.folder))])

  const created = photos.filter((p) => !existingIds.has(p.id)).length
  const body: ImportPhotosResponse = { created, updated: photos.length - created }
  return c.json(body, 200)
})

/**
 * Recalcule les rafales et séries de toute la réserve, sans rien réimporter
 * (appelé par l'import depuis l'app, même quand tout est déjà en ligne).
 */
importRoutes.post('/regroup', async (c) => {
  const body: ImportRegroupResponse = { grouped: await regroup(c.env.DB) }
  return c.json(body, 200)
})

/** Envoie un fichier image dans R2 (miniature, version d'affichage ou HD). */
importRoutes.put('/files/*', async (c) => {
  const key = decodeURIComponent(c.req.path.replace(/^\/api\/import\/files\//, ''))
  if (!isImageKey(key)) return c.json({ error: 'Invalid key' }, 400)

  const contentType = c.req.header('Content-Type') ?? ''
  if (!IMAGE_TYPES.includes(contentType)) return c.json({ error: 'Unsupported image type' }, 415)

  const body = await c.req.arrayBuffer()
  if (body.byteLength === 0 || body.byteLength > MAX_IMAGE_BYTES) {
    return c.json({ error: 'Invalid image size' }, 413)
  }

  // Garde-fou des coûts : au-delà de 10 Go, l'espace photos devient payant.
  if (!(await storageMeter.fits(c.env.PHOTOS, body.byteLength, maxStorageBytes(c.env)))) {
    return c.json({ error: 'Storage limit reached' }, 507)
  }

  await c.env.PHOTOS.put(key, body, { httpMetadata: { contentType } })
  storageMeter.add(body.byteLength)
  return c.json({ key, size: body.byteLength }, 201)
})
