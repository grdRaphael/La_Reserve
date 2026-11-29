import { and, count, eq, inArray, ne, sql } from 'drizzle-orm'
import type { Milestone, SubjectProgress } from '../shared/api'
import {
  PHOTOS_PER_GLOBAL_MILESTONE,
  PHOTOS_PER_MILESTONE,
  TOKENS_PER_GLOBAL_MILESTONE,
  TOKENS_PER_MILESTONE,
} from '../shared/constants'
import type { Db } from './db/client'
import { gameState, photo, photoTag, progress, tag } from './db/schema'

/**
 * Nombre de photos gardées (non écartées) par sujet, et dernier palier fêté.
 * Sans `tagIds`, renvoie tous les sujets qui ont au moins une photo ou un palier.
 */
export async function subjectProgress(db: Db, tagIds?: string[]): Promise<SubjectProgress[]> {
  if (tagIds?.length === 0) return []
  const subjectFilter = tagIds
    ? and(eq(tag.kind, 'subject'), inArray(tag.id, tagIds))
    : eq(tag.kind, 'subject')

  const rows = await db
    .select({
      tagId: tag.id,
      count: sql<number>`count(${photo.id})`,
      level: sql<number>`coalesce(max(${progress.level}), 0)`,
    })
    .from(tag)
    .leftJoin(photoTag, eq(photoTag.tagId, tag.id))
    .leftJoin(photo, and(eq(photo.id, photoTag.photoId), ne(photo.status, 'rejected')))
    .leftJoin(progress, eq(progress.tagId, tag.id))
    .where(subjectFilter)
    .groupBy(tag.id)

  return rows
    .map((row) => ({ tagId: row.tagId, count: Number(row.count), level: Number(row.level) }))
    .filter((row) => tagIds !== undefined || row.count > 0 || row.level > 0)
}

/**
 * Met à jour les paliers des sujets touchés : un palier tous les 10 photos.
 * Un palier n'est fêté qu'une fois, même si une photo est écartée puis remise. Seule une
 * annulation (`undone`, ticket n°22) fait redescendre le palier et reprend ses points.
 */
export async function updateMilestones(
  db: Db,
  tagIds: string[],
  undone: string[] = [],
  /** Une photo a été annulée (même sans sujet) : le palier global peut redescendre. */
  globalUndo = false,
): Promise<{ progress: SubjectProgress[]; milestones: Milestone[]; tokens: number; sortedCount: number }> {
  const current = await subjectProgress(db, tagIds)
  const milestones: Milestone[] = []

  for (const subject of current) {
    const reached = Math.floor(subject.count / PHOTOS_PER_MILESTONE)
    if (reached < subject.level && undone.includes(subject.tagId)) {
      const lost = (subject.level - reached) * TOKENS_PER_MILESTONE
      await db.batch([
        db
          .update(progress)
          .set({ level: reached, updatedAt: new Date() })
          .where(eq(progress.tagId, subject.tagId)),
        db
          .update(gameState)
          .set({ tokens: sql`max(0, ${gameState.tokens} - ${lost})`, updatedAt: new Date() })
          .where(eq(gameState.id, 1)),
      ])
      subject.level = reached
      continue
    }
    if (reached <= subject.level) continue
    const tokens = (reached - subject.level) * TOKENS_PER_MILESTONE
    await db.batch([
      db
        .insert(progress)
        .values({ tagId: subject.tagId, level: reached })
        .onConflictDoUpdate({ target: progress.tagId, set: { level: reached, updatedAt: new Date() } }),
      db
        .update(gameState)
        .set({ tokens: sql`${gameState.tokens} + ${tokens}`, updatedAt: new Date() })
        .where(eq(gameState.id, 1)),
    ])
    milestones.push({ kind: 'subject', tagId: subject.tagId, level: reached, tokens })
    subject.level = reached
  }

  const global = await updateGlobalMilestone(db, undone.length > 0 || globalUndo)
  if (global.milestone) milestones.push(global.milestone)
  return { progress: current, milestones, tokens: await currentTokens(db), sortedCount: global.sortedCount }
}

/**
 * Palier global (ticket n°28) : toutes les 50 photos triées, tous sujets confondus.
 * Fêté une seule fois ; seule une annulation le fait redescendre (et reprend ses points).
 */
async function updateGlobalMilestone(
  db: Db,
  allowDecrease: boolean,
): Promise<{ sortedCount: number; milestone: Milestone | null }> {
  const [[sorted], [state]] = await db.batch([
    db.select({ total: count() }).from(photo).where(eq(photo.status, 'sorted')),
    db.select({ level: gameState.globalLevel }).from(gameState).where(eq(gameState.id, 1)),
  ])
  const sortedCount = sorted?.total ?? 0
  const level = state?.level ?? 0
  const reached = Math.floor(sortedCount / PHOTOS_PER_GLOBAL_MILESTONE)
  if (reached > level) {
    const tokens = (reached - level) * TOKENS_PER_GLOBAL_MILESTONE
    await db
      .update(gameState)
      .set({ globalLevel: reached, tokens: sql`${gameState.tokens} + ${tokens}`, updatedAt: new Date() })
      .where(eq(gameState.id, 1))
    return {
      sortedCount,
      milestone: { kind: 'global', level: reached, photos: reached * PHOTOS_PER_GLOBAL_MILESTONE, tokens },
    }
  }
  if (reached < level && allowDecrease) {
    const lost = (level - reached) * TOKENS_PER_GLOBAL_MILESTONE
    await db
      .update(gameState)
      .set({
        globalLevel: reached,
        tokens: sql`max(0, ${gameState.tokens} - ${lost})`,
        updatedAt: new Date(),
      })
      .where(eq(gameState.id, 1))
  }
  return { sortedCount, milestone: null }
}

export async function currentTokens(db: Db): Promise<number> {
  const [state] = await db.select({ tokens: gameState.tokens }).from(gameState).where(eq(gameState.id, 1))
  return state?.tokens ?? 0
}

/** Nombre de photos par état du tri. */
export async function photoTotals(db: Db) {
  const rows = await db.select({ status: photo.status, total: count() }).from(photo).groupBy(photo.status)
  const byStatus = Object.fromEntries(rows.map((row) => [row.status, row.total]))
  const toSort = byStatus.to_sort ?? 0
  const sorted = byStatus.sorted ?? 0
  const rejected = byStatus.rejected ?? 0
  return { total: toSort + sorted + rejected, toSort, sorted, rejected }
}
