import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import * as schema from '../server/db/schema'

const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations')

/** Fichiers de migration dans l'ordre où Wrangler les applique. */
export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

/**
 * Base SQLite en mémoire avec toutes les migrations appliquées, comme D1.
 * D1 est du SQLite : les contraintes, index et clés étrangères se comportent pareil.
 */
export function createTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  // D1 vérifie les clés étrangères par défaut ; SQLite seul, non.
  db.exec('PRAGMA foreign_keys = ON')
  for (const file of migrationFiles()) {
    db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'))
  }
  return db
}

/** Drizzle branché sur la base de test, pour vérifier les types du schéma. */
export function drizzleOn(db: DatabaseSync) {
  return drizzle(
    async (query, params, method) => {
      const stmt = db.prepare(query)
      stmt.setReturnArrays(true)
      const values = params as never[]
      if (method === 'run') {
        stmt.run(...values)
        return { rows: [] }
      }
      if (method === 'get') {
        return { rows: (stmt.get(...values) ?? undefined) as unknown as unknown[] }
      }
      return { rows: stmt.all(...values) as unknown as unknown[][] }
    },
    { schema },
  )
}

let photoCounter = 0

/** Une photo valide minimale, à compléter selon le test. */
export function samplePhoto(overrides: Partial<schema.NewPhoto> = {}): schema.NewPhoto {
  photoCounter += 1
  return {
    id: `p${photoCounter}`,
    sourcePath: `2024/2024_10_15_EC Lions Zebra/IMG_${1000 + photoCounter}`,
    sourceFormat: 'CR3+JPG',
    folder: '2024_10_15_EC Lions Zebra',
    width: 6000,
    height: 4000,
    thumbKey: `thumb/p${photoCounter}.webp`,
    displayKey: `display/p${photoCounter}.webp`,
    shuffleRank: photoCounter,
    ...overrides,
  }
}
