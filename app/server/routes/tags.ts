import { and, asc, eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { createTagBody, type TagDto, type TagsResponse } from '../../shared/api'
import { getDb } from '../db/client'
import { tag } from '../db/schema'
import type { AppEnv } from '../env'
import { validate } from '../validate'

const tagColumns = {
  id: tag.id,
  kind: tag.kind,
  category: tag.category,
  label: tag.label,
  color: tag.color,
  emoji: tag.emoji,
  isCustom: tag.isCustom,
  sortOrder: tag.sortOrder,
}

export const tagRoutes = new Hono<AppEnv>()

/** Tous les tags visibles : sujets de la liste de départ et tags créés pendant le tri. */
tagRoutes.get('/', async (c) => {
  const tags: TagDto[] = await getDb(c.env.DB)
    .select(tagColumns)
    .from(tag)
    .where(eq(tag.hidden, false))
    .orderBy(asc(tag.kind), asc(tag.sortOrder), asc(tag.label))
  const body: TagsResponse = { tags }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Crée un tag pendant le tri (ex. « Barrière »). Si un tag du même type porte déjà
 * ce nom, on renvoie celui-là plutôt que de créer un doublon.
 */
tagRoutes.post('/', validate('json', createTagBody), async (c) => {
  const input = c.req.valid('json')
  const db = getDb(c.env.DB)

  const [existing] = await db
    .select(tagColumns)
    .from(tag)
    .where(and(eq(tag.kind, input.kind), sql`lower(${tag.label}) = lower(${input.label})`))
  if (existing) return c.json({ tag: existing, created: false }, 200)

  const [created] = await db
    .insert(tag)
    .values({ id: `custom-${crypto.randomUUID().slice(0, 8)}`, ...input, isCustom: true })
    .returning(tagColumns)
  return c.json({ tag: created, created: true }, 201)
})
