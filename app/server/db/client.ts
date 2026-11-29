import { drizzle } from 'drizzle-orm/d1'
import * as schema from './schema'

/** Accès typé à la base D1 depuis l'API. */
export function getDb(d1: D1Database) {
  return drizzle(d1, { schema })
}

export type Db = ReturnType<typeof getDb>
