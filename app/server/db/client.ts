import type { BatchItem } from 'drizzle-orm/batch'
import { drizzle } from 'drizzle-orm/d1'
import * as schema from './schema'

/** Accès typé à la base D1 depuis l'API. */
export function getDb(d1: D1Database) {
  return drizzle(d1, { schema })
}

export type Db = ReturnType<typeof getDb>

export type Statement = BatchItem<'sqlite'>

/** Lot d'écritures exécuté d'un bloc par D1 (tout ou rien). Il doit contenir au moins une requête. */
export function asBatch(statements: Statement[]): [Statement, ...Statement[]] {
  if (statements.length === 0) throw new Error('Empty batch')
  return statements as [Statement, ...Statement[]]
}
