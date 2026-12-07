import { and, eq, inArray, ne, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { type EventResult, type EventsResponse, eventsBody, type SortEvent } from '../../shared/api'
import { ASPECT_TAGS } from '../../shared/aspects'
import { type Db, getDb, type Statement } from '../db/client'
import { event, photo, photoTag, photoUsage, tag } from '../db/schema'
import type { AppEnv } from '../env'
import { updateMilestones } from '../progress'
import { validate } from '../validate'

type PhotoState = Pick<typeof photo.$inferSelect, 'status' | 'category' | 'love' | 'sharpness'>
/** Ce qu'on garde en plus dans le journal pour une annulation : les tags qu'avait la photo. */
type BeforeExtra = { tags?: string[] }

/**
 * Traduit un geste en écritures dans la base. Le journal est écrit en premier : si le
 * geste a déjà été reçu, la clé primaire refuse l'insertion et tout le lot est annulé.
 * `before` garde l'état d'avant, pour pouvoir annuler le geste (ticket n°22).
 */
function statementsFor(db: Db, e: SortEvent, before: PhotoState & BeforeExtra): [Statement, ...Statement[]] {
  const { id, type, photoId, createdAt, ...details } = e
  const at = new Date(createdAt)
  const now = new Date()
  const journal = db
    .insert(event)
    .values({ id, type, photoId, payload: { ...details, before }, createdAt: at })
  const thisPhoto = eq(photo.id, photoId)

  switch (e.type) {
    case 'photo.categorize':
      return [journal, db.update(photo).set({ category: e.category, updatedAt: now }).where(thisPhoto)]
    case 'photo.tag':
      return [journal, db.insert(photoTag).values({ photoId, tagId: e.tagId }).onConflictDoNothing()]
    case 'photo.untag':
      return [
        journal,
        db.delete(photoTag).where(and(eq(photoTag.photoId, photoId), eq(photoTag.tagId, e.tagId))),
      ]
    case 'photo.rate':
      return [
        journal,
        db
          .update(photo)
          .set({
            ...(e.love !== undefined && { love: e.love }),
            ...(e.sharpness !== undefined && { sharpness: e.sharpness }),
            updatedAt: now,
          })
          .where(thisPhoto),
      ]
    case 'photo.usage':
      return [
        journal,
        db
          .insert(photoUsage)
          .values({ photoId, usage: e.usage, enabled: e.enabled, forced: e.forced })
          .onConflictDoUpdate({
            target: [photoUsage.photoId, photoUsage.usage],
            set: { enabled: e.enabled, forced: e.forced, updatedAt: now },
          }),
      ]
    case 'photo.complete':
      return [
        journal,
        db
          .update(photo)
          .set({ status: 'sorted', sortedAt: at, updatedAt: now })
          .where(and(thisPhoto, ne(photo.status, 'rejected'))),
      ]
    case 'photo.reject':
      return [
        journal,
        db.update(photo).set({ status: 'rejected', sortedAt: at, updatedAt: now }).where(thisPhoto),
      ]
    case 'photo.reset':
      // Annuler : la photo repart de zéro dans la file (ses gestes restent dans le journal).
      return [
        journal,
        db
          .update(photo)
          .set({
            status: 'to_sort',
            category: null,
            love: null,
            sharpness: null,
            sortedAt: null,
            updatedAt: now,
          })
          .where(thisPhoto),
        db.delete(photoTag).where(eq(photoTag.photoId, photoId)),
        db.delete(photoUsage).where(eq(photoUsage.photoId, photoId)),
      ]
    case 'photo.restore':
      // Sortie de la corbeille : retour dans la file si elle n'avait pas encore été triée.
      return [
        journal,
        db
          .update(photo)
          .set({
            status: sql`case when ${photo.category} is null then 'to_sort' else 'sorted' end`,
            updatedAt: now,
          })
          .where(and(thisPhoto, eq(photo.status, 'rejected'))),
      ]
  }
}

/** Nouvel état de la photo après le geste (pour le « before » des gestes suivants du lot). */
function nextState(state: PhotoState, e: SortEvent): PhotoState {
  switch (e.type) {
    case 'photo.categorize':
      return { ...state, category: e.category }
    case 'photo.rate':
      return {
        ...state,
        ...(e.love !== undefined && { love: e.love }),
        ...(e.sharpness !== undefined && { sharpness: e.sharpness }),
      }
    case 'photo.complete':
      return state.status === 'rejected' ? state : { ...state, status: 'sorted' }
    case 'photo.reject':
      return { ...state, status: 'rejected' }
    case 'photo.restore':
      return state.status !== 'rejected' ? state : { ...state, status: state.category ? 'sorted' : 'to_sort' }
    case 'photo.reset':
      return { status: 'to_sort', category: null, love: null, sharpness: null }
    default:
      return state
  }
}

export const eventRoutes = new Hono<AppEnv>()

/**
 * Enregistre les gestes du tri, dans l'ordre. Chaque geste est appliqué d'un bloc
 * (tout ou rien), et un geste déjà reçu est ignoré : l'app peut renvoyer sans risque
 * tout ce qui n'a pas été confirmé, par exemple après une coupure de réseau.
 */
eventRoutes.post('/', validate('json', eventsBody), async (c) => {
  const { events } = c.req.valid('json')
  const db = getDb(c.env.DB)

  const eventIds = [...new Set(events.map((e) => e.id))]
  const photoIds = [...new Set(events.map((e) => e.photoId))]
  const tagIds = [...new Set(events.flatMap((e) => ('tagId' in e ? [e.tagId] : [])))]

  const [known, photos, tags] = await db.batch([
    db.select({ id: event.id }).from(event).where(inArray(event.id, eventIds)),
    db
      .select({
        id: photo.id,
        status: photo.status,
        category: photo.category,
        love: photo.love,
        sharpness: photo.sharpness,
      })
      .from(photo)
      .where(inArray(photo.id, photoIds)),
    db
      .select({ id: tag.id, kind: tag.kind })
      .from(tag)
      .where(inArray(tag.id, tagIds.length > 0 ? tagIds : [''])),
  ])

  const seen = new Set(known.map((row) => row.id))
  const states = new Map<string, PhotoState>(photos.map(({ id, ...state }) => [id, state]))
  const tagKinds = new Map(tags.map((row) => [row.id, row.kind]))

  // Aspects photo (tickets n°61 et n°62) : leurs tags « ambiance » masqués sont créés la
  // première fois qu'on s'en sert, plutôt que par une migration.
  const missingAspects = ASPECT_TAGS.filter(
    (aspect) => tagIds.includes(aspect.id) && !tagKinds.has(aspect.id),
  )
  if (missingAspects.length > 0) {
    await db
      .insert(tag)
      .values(
        missingAspects.map((aspect) => ({
          id: aspect.id,
          kind: 'mood' as const,
          label: aspect.label,
          hidden: true,
        })),
      )
      .onConflictDoNothing()
    const created = await db
      .select({ id: tag.id, kind: tag.kind })
      .from(tag)
      .where(
        inArray(
          tag.id,
          missingAspects.map((aspect) => aspect.id),
        ),
      )
    for (const row of created) tagKinds.set(row.id, row.kind)
  }
  const touchedPhotos = new Set<string>()
  /** Sujets dont une photo a été annulée : leur palier peut redescendre (points repris). */
  const undoneSubjects = new Set<string>()
  let anyUndo = false
  const touchedSubjects = new Set<string>()
  const results: EventResult[] = []

  for (const e of events) {
    if (seen.has(e.id)) {
      results.push({ id: e.id, status: 'duplicate' })
      continue
    }
    seen.add(e.id)

    const state = states.get(e.photoId)
    if (!state) {
      results.push({ id: e.id, status: 'rejected', error: 'Unknown photo' })
      continue
    }
    if ('tagId' in e && !tagKinds.has(e.tagId)) {
      results.push({ id: e.id, status: 'rejected', error: 'Unknown tag' })
      continue
    }
    if (e.type === 'photo.rate' && e.love === undefined && e.sharpness === undefined) {
      results.push({ id: e.id, status: 'rejected', error: 'Nothing to rate' })
      continue
    }

    let before: PhotoState & BeforeExtra = state
    if (e.type === 'photo.reset') {
      // On note ses tags avant de les retirer : pour le journal, et pour ses paliers.
      const tags = await db
        .select({ tagId: photoTag.tagId, kind: tag.kind })
        .from(photoTag)
        .innerJoin(tag, eq(tag.id, photoTag.tagId))
        .where(eq(photoTag.photoId, e.photoId))
      before = { ...state, tags: tags.map((row) => row.tagId) }
      for (const row of tags) if (row.kind === 'subject') undoneSubjects.add(row.tagId)
      anyUndo = true
    }

    try {
      await db.batch(statementsFor(db, e, before))
    } catch (err) {
      // Reçu entre-temps par une autre requête : c'est un doublon, pas une erreur.
      const message = String((err as { cause?: unknown }).cause ?? err)
      if (message.includes('UNIQUE constraint failed: event.id')) {
        results.push({ id: e.id, status: 'duplicate' })
        continue
      }
      throw err
    }

    states.set(e.photoId, nextState(state, e))
    results.push({ id: e.id, status: 'applied' })
    if ('tagId' in e) {
      if (tagKinds.get(e.tagId) === 'subject') touchedSubjects.add(e.tagId)
    } else if (e.type === 'photo.reject' || e.type === 'photo.restore') {
      touchedPhotos.add(e.photoId)
    }
  }

  // Écarter ou restaurer une photo change le compte de tous ses sujets.
  if (touchedPhotos.size > 0) {
    const rows = await db
      .select({ tagId: photoTag.tagId })
      .from(photoTag)
      .innerJoin(tag, eq(tag.id, photoTag.tagId))
      .where(and(inArray(photoTag.photoId, [...touchedPhotos]), eq(tag.kind, 'subject')))
    for (const row of rows) touchedSubjects.add(row.tagId)
  }

  for (const subject of undoneSubjects) touchedSubjects.add(subject)
  const { progress, milestones, tokens, sortedCount } = await updateMilestones(
    db,
    [...touchedSubjects],
    [...undoneSubjects],
    anyUndo,
  )
  const body: EventsResponse = { results, milestones, progress, tokens, sortedCount }
  return c.json(body, 200)
})
