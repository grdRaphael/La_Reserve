import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { createApp } from '../server/app'
import type { Env } from '../server/env'
import { resetStorageMeter } from '../server/storageGuard'
import { createTestDb } from './db-helpers'

/**
 * Fausse D1 posée sur une vraie base SQLite en mémoire : les requêtes de l'API passent
 * par le vrai pilote Drizzle pour D1 et s'exécutent pour de vrai.
 */
class FakeStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly query: string,
    private readonly params: SQLInputValue[] = [],
  ) {}

  bind(...params: unknown[]) {
    return new FakeStatement(this.db, this.query, params as SQLInputValue[])
  }

  private execute() {
    const stmt = this.db.prepare(this.query)
    if (stmt.columns().length === 0) {
      const info = stmt.run(...this.params)
      return { results: [], success: true, meta: { changes: Number(info.changes) } }
    }
    return { results: stmt.all(...this.params), success: true, meta: {} }
  }

  async all() {
    return this.execute()
  }

  async run() {
    return this.execute()
  }

  async first(column?: string) {
    const row = this.execute().results[0] as Record<string, unknown> | undefined
    if (!row) return null
    return column ? row[column] : row
  }

  async raw() {
    const stmt = this.db.prepare(this.query)
    stmt.setReturnArrays(true)
    return stmt.all(...this.params)
  }

  /** Utilisé par batch() : exécution synchrone dans la transaction. */
  runSync() {
    return this.execute()
  }
}

export function fakeD1(db: DatabaseSync): D1Database {
  return {
    prepare: (query: string) => new FakeStatement(db, query),
    // Comme D1 : un lot s'exécute dans une transaction, tout ou rien.
    batch: async (statements: FakeStatement[]) => {
      db.exec('BEGIN')
      try {
        const results = statements.map((statement) => statement.runSync())
        db.exec('COMMIT')
        return results
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    },
    exec: async (query: string) => {
      db.exec(query)
      return { count: 0, duration: 0 }
    },
  } as unknown as D1Database
}

type StoredObject = { body: Uint8Array<ArrayBuffer>; contentType: string; etag: string; uploaded: Date }

/** Faux espace R2 en mémoire. */
export function fakeR2(): R2Bucket & { objects: Map<string, StoredObject> } {
  const objects = new Map<string, StoredObject>()
  let version = 0

  const toObject = (key: string, stored: StoredObject, withBody: boolean) => ({
    key,
    size: stored.body.byteLength,
    httpEtag: `"${stored.etag}"`,
    etag: stored.etag,
    writeHttpMetadata: (headers: Headers) => headers.set('Content-Type', stored.contentType),
    ...(withBody && { body: new Blob([stored.body]).stream() }),
  })

  return {
    objects,
    async put(key: string, value: ArrayBuffer, options?: R2PutOptions) {
      const contentType = (options?.httpMetadata as R2HTTPMetadata | undefined)?.contentType ?? ''
      version += 1
      objects.set(key, {
        body: new Uint8Array(value),
        contentType,
        etag: `v${version}`,
        uploaded: new Date(),
      })
      return null
    },
    async list(options?: { prefix?: string; cursor?: string; limit?: number }) {
      const prefix = options?.prefix ?? ''
      const listed = [...objects.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, stored]) => ({ key, size: stored.body.byteLength, uploaded: stored.uploaded }))
      const start = Number(options?.cursor ?? 0)
      const end = start + (options?.limit ?? 1000)
      return end < listed.length
        ? { objects: listed.slice(start, end), truncated: true, cursor: String(end) }
        : { objects: listed.slice(start), truncated: false }
    },
    async delete(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key)
    },
    async head(key: string) {
      const stored = objects.get(key)
      return stored ? toObject(key, stored, false) : null
    },
    async get(key: string, options?: { onlyIf?: Headers }) {
      const stored = objects.get(key)
      if (!stored) return null
      const ifNoneMatch = options?.onlyIf?.get('If-None-Match')
      return toObject(key, stored, ifNoneMatch !== `"${stored.etag}"`)
    },
  } as unknown as R2Bucket & { objects: Map<string, StoredObject> }
}

export const IMPORT_TOKEN = 'jeton-import-de-test'
export const IMAGE_SIGNING_KEY = 'cle-de-signature-de-test'

/** Une API complète branchée sur une base et un espace photos de test. */
export function createTestApi(overrides: Partial<Env> = {}) {
  const sqlite = createTestDb()
  const photos = fakeR2()
  const env: Env = {
    APP_ENV: 'test',
    DB: fakeD1(sqlite),
    PHOTOS: photos,
    IMAGE_SIGNING_KEY,
    IMPORT_TOKEN,
    ...overrides,
  }
  const app = createApp()
  resetStorageMeter()

  const request = (path: string, init: RequestInit = {}) => app.request(path, init, env)
  const json = (method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
    request(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  const asImporter = { Authorization: `Bearer ${IMPORT_TOKEN}` }

  return { sqlite, photos, env, request, json, asImporter }
}
