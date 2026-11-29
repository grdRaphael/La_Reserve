import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { createTagBody, mergeTagBody, type TagDto, type TagsResponse, updateTagBody } from '../../shared/api'
import { type Db, getDb } from '../db/client'
import { photoTag, tag } from '../db/schema'
import type { AppEnv } from '../env'
import { validate } from '../validate'

/** Couleurs attribuées aux tags créés dans l'app (modifiables ensuite). */
export const TAG_PALETTE = [
  '#E76F51',
  '#2A9D8F',
  '#E9C46A',
  '#8AB17D',
  '#6D597A',
  '#F4A261',
  '#4D908E',
  '#B56576',
]

/** Une couleur stable pour un nom de tag : « Barrière » a toujours la même. */
export function colorFor(label: string): string {
  let hash = 0
  for (const char of label.toLowerCase()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return TAG_PALETTE[hash % TAG_PALETTE.length] ?? '#8D99AE'
}

const tagColumns = {
  id: tag.id,
  kind: tag.kind,
  category: tag.category,
  label: tag.label,
  color: tag.color,
  emoji: tag.emoji,
  isCustom: tag.isCustom,
  sortOrder: tag.sortOrder,
  hidden: tag.hidden,
  photoCount: sql<number>`(select count(*) from ${photoTag} where ${photoTag.tagId} = ${tag.id})`,
}

async function findTag(db: Db, id: string): Promise<TagDto | undefined> {
  const [found] = await db.select(tagColumns).from(tag).where(eq(tag.id, id))
  return found ? { ...found, photoCount: Number(found.photoCount) } : undefined
}

export const tagRoutes = new Hono<AppEnv>()

/**
 * Les tags, avec le nombre de photos qui portent chacun. Les tags masqués ne sont
 * renvoyés qu'avec `?tous=1` (écran « Mes tags »).
 */
tagRoutes.get('/', async (c) => {
  const all = c.req.query('tous') === '1'
  const rows = await getDb(c.env.DB)
    .select(tagColumns)
    .from(tag)
    .where(all ? undefined : eq(tag.hidden, false))
    .orderBy(asc(tag.kind), asc(tag.sortOrder), asc(tag.label))
  const body: TagsResponse = { tags: rows.map((row) => ({ ...row, photoCount: Number(row.photoCount) })) }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Crée un tag pendant le tri (ex. « Barrière »), avec une couleur attribuée d'office.
 * Si un tag du même type porte déjà ce nom, on renvoie celui-là (et on le réaffiche
 * s'il était masqué) plutôt que de créer un doublon.
 */
tagRoutes.post('/', validate('json', createTagBody), async (c) => {
  const input = c.req.valid('json')
  const db = getDb(c.env.DB)

  const [existing] = await db
    .select({ id: tag.id, hidden: tag.hidden })
    .from(tag)
    .where(and(eq(tag.kind, input.kind), sql`lower(${tag.label}) = lower(${input.label})`))
  if (existing) {
    if (existing.hidden) await db.update(tag).set({ hidden: false }).where(eq(tag.id, existing.id))
    return c.json({ tag: await findTag(db, existing.id), created: false }, 200)
  }

  const id = `custom-${crypto.randomUUID().slice(0, 8)}`
  await db.insert(tag).values({ id, ...input, color: input.color ?? colorFor(input.label), isCustom: true })
  return c.json({ tag: await findTag(db, id), created: true }, 201)
})

/** Renommer, changer le type ou la couleur, masquer ou réafficher un tag. */
tagRoutes.patch('/:id', validate('json', updateTagBody), async (c) => {
  const id = c.req.param('id')
  const changes = c.req.valid('json')
  const db = getDb(c.env.DB)
  const current = await findTag(db, id)
  if (!current) return c.json({ error: 'Not found' }, 404)

  if (changes.label !== undefined || changes.kind !== undefined) {
    const label = changes.label ?? current.label
    const kind = changes.kind ?? current.kind
    const [clash] = await db
      .select({ id: tag.id })
      .from(tag)
      .where(and(eq(tag.kind, kind), ne(tag.id, id), sql`lower(${tag.label}) = lower(${label})`))
    if (clash) return c.json({ error: 'Label already used', existing: clash.id }, 409)
  }

  await db.update(tag).set(changes).where(eq(tag.id, id))
  return c.json({ tag: await findTag(db, id) }, 200)
})

/**
 * Fusionne un tag créé dans l'app dans un autre : toutes ses photos et suggestions
 * passent à l'autre tag, puis il disparaît. Les tags de la liste de départ ne se
 * fusionnent pas (ils reviendraient au prochain import) : on peut les masquer.
 */
tagRoutes.post('/:id/merge', validate('json', mergeTagBody), async (c) => {
  const id = c.req.param('id')
  const { into } = c.req.valid('json')
  if (id === into) return c.json({ error: 'Same tag' }, 400)
  const db = getDb(c.env.DB)
  const [source, target] = await Promise.all([findTag(db, id), findTag(db, into)])
  if (!source || !target) return c.json({ error: 'Not found' }, 404)
  if (!source.isCustom) return c.json({ error: 'Only custom tags can be merged' }, 400)

  // Tout ou rien : les photos et suggestions passent au tag cible, puis la source disparaît
  // (sa suppression retire aussi ses anciennes lignes, en cascade).
  await c.env.DB.batch([
    c.env.DB.prepare(
      `insert or ignore into photo_tag (photo_id, tag_id, created_at)
       select photo_id, ?1, created_at from photo_tag where tag_id = ?2`,
    ).bind(into, id),
    c.env.DB.prepare(
      `insert or ignore into photo_suggestion (photo_id, tag_id, source, score)
       select photo_id, ?1, source, score from photo_suggestion where tag_id = ?2`,
    ).bind(into, id),
    c.env.DB.prepare('delete from tag where id = ?1').bind(id),
  ])
  return c.json({ tag: await findTag(db, into) }, 200)
})

/**
 * Supprime un tag créé dans l'app (après confirmation dans l'app, qui affiche le nombre
 * de photos concernées). Les photos restent : elles perdent seulement ce tag.
 */
tagRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id')
  const db = getDb(c.env.DB)
  const current = await findTag(db, id)
  if (!current) return c.json({ error: 'Not found' }, 404)
  if (!current.isCustom) return c.json({ error: 'Only custom tags can be deleted' }, 400)
  await db.delete(tag).where(eq(tag.id, id))
  return c.json({ deleted: id, photos: current.photoCount }, 200)
})
