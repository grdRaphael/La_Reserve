import { Hono } from 'hono'
import type { ProgressResponse } from '../../shared/api'
import { getDb } from '../db/client'
import type { AppEnv } from '../env'
import { currentTokens, photoTotals, subjectProgress } from '../progress'

export const progressRoutes = new Hono<AppEnv>()

/** Où en est le tri : photos par état, sujets et paliers, tokens. */
progressRoutes.get('/', async (c) => {
  const db = getDb(c.env.DB)
  const [totals, subjects, tokens] = await Promise.all([
    photoTotals(db),
    subjectProgress(db),
    currentTokens(db),
  ])
  const body: ProgressResponse = { ...totals, tokens, subjects }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})
