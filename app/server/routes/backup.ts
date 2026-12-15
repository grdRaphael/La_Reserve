import { Hono } from 'hono'
import { z } from 'zod'
import {
  BACKUP_NAME,
  BACKUP_TABLES,
  BACKUPS_KEPT,
  type BackupInfo,
  type BackupRow,
  type BackupTable,
  type ExportPage,
} from '../../shared/backup'
import type { AppEnv } from '../env'
import { validate } from '../validate'

/**
 * Sauvegardes et exports (ticket n°27). L'offre gratuite de Cloudflare limite chaque
 * requête à 10 ms de calcul : le serveur ne fait donc que des petites choses (une page
 * de lignes, ranger un fichier). C'est l'app qui assemble la sauvegarde et les exports.
 */
export const backupRoutes = new Hono<AppEnv>()

const PREFIX = 'backups/'
/** Une sauvegarde compressée pèse bien moins : au-delà, c'est une erreur (garde-fou des coûts). */
const MAX_BACKUP_BYTES = 20 * 1024 * 1024

const exportQuery = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
})

function isTable(name: string): name is BackupTable {
  return (BACKUP_TABLES as readonly string[]).includes(name)
}

/** Une page de lignes d'une table, dans l'ordre d'enregistrement (rowid de SQLite). */
backupRoutes.get('/export/:table', validate('query', exportQuery), async (c) => {
  const table = c.req.param('table')
  if (!isTable(table)) return c.json({ error: 'Unknown table' }, 404)
  const { after, limit } = c.req.valid('query')
  // Le nom de table vient de la liste fixe ci-dessus : pas de risque d'injection.
  const { results } = await c.env.DB.prepare(
    `select rowid as _rowid, * from ${table} where rowid > ?1 order by rowid limit ?2`,
  )
    .bind(after, limit)
    .all<BackupRow & { _rowid: number }>()
  const rows = results.map(({ _rowid, ...row }) => row)
  const last = results.at(-1)?._rowid
  const body: ExportPage = { rows, next: results.length === limit && last !== undefined ? last : null }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/** Les sauvegardes rangées dans R2, de la plus récente à la plus ancienne. */
backupRoutes.get('/backups', async (c) => {
  const listed = await c.env.PHOTOS.list({ prefix: PREFIX })
  const backups: BackupInfo[] = listed.objects
    .map((object) => ({
      name: object.key.slice(PREFIX.length),
      size: object.size,
      uploadedAt: object.uploaded.toISOString(),
    }))
    .filter((backup) => BACKUP_NAME.test(backup.name))
    .sort((a, b) => b.name.localeCompare(a.name))
  return c.json({ backups }, 200, { 'Cache-Control': 'no-store' })
})

/** Range une sauvegarde (fichier compressé préparé par l'app), puis garde les 12 dernières. */
backupRoutes.put('/backups/:name', async (c) => {
  const name = c.req.param('name')
  if (!BACKUP_NAME.test(name)) return c.json({ error: 'Invalid backup name' }, 400)
  const body = await c.req.arrayBuffer()
  if (body.byteLength === 0) return c.json({ error: 'Empty backup' }, 400)
  if (body.byteLength > MAX_BACKUP_BYTES) return c.json({ error: 'Backup too large' }, 413)
  await c.env.PHOTOS.put(PREFIX + name, body, { httpMetadata: { contentType: 'application/gzip' } })

  const listed = await c.env.PHOTOS.list({ prefix: PREFIX })
  const old = listed.objects
    .map((object) => object.key)
    .filter((key) => BACKUP_NAME.test(key.slice(PREFIX.length)))
    .sort()
    .reverse()
    .slice(BACKUPS_KEPT)
  if (old.length > 0) await c.env.PHOTOS.delete(old)
  return c.json({ name, size: body.byteLength, removed: old.length }, 201)
})

/** Télécharge une sauvegarde. */
backupRoutes.get('/backups/:name', async (c) => {
  const name = c.req.param('name')
  if (!BACKUP_NAME.test(name)) return c.json({ error: 'Invalid backup name' }, 400)
  const object = await c.env.PHOTOS.get(PREFIX + name)
  if (!object || !('body' in object)) return c.json({ error: 'Not found' }, 404)
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/gzip',
      'Content-Disposition': `attachment; filename="la-reserve-${name}"`,
    },
  })
})

/** Colonnes réelles d'une table : seules celles-là sont acceptées à la restauration. */
async function columnsOf(db: D1Database, table: BackupTable): Promise<Set<string>> {
  const { results } = await db.prepare(`pragma table_info(${table})`).all<{ name: string }>()
  return new Set(results.map((column) => column.name))
}

/** D1 accepte au plus 100 valeurs par requête : on découpe les insertions en conséquence. */
const MAX_BOUND_VALUES = 100

export const restoreRoutes = new Hono<AppEnv>()

/**
 * Restauration, étape 1 : vide toutes les tables (protégée par la clé du script d'import).
 * Les étapes suivantes renvoient les lignes de chaque table, par petits paquets.
 */
restoreRoutes.post('/wipe', async (c) => {
  const statements = [...BACKUP_TABLES].reverse().map((table) => c.env.DB.prepare(`delete from ${table}`))
  await c.env.DB.batch(statements)
  return c.json({ wiped: BACKUP_TABLES.length }, 200)
})

const restoreBody = z.object({
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))).max(500),
})

/** Restauration, étape 2 : réinsère un paquet de lignes d'une table. */
restoreRoutes.post('/:table', validate('json', restoreBody), async (c) => {
  const table = c.req.param('table')
  if (!isTable(table)) return c.json({ error: 'Unknown table' }, 404)
  const { rows } = c.req.valid('json')
  if (rows.length === 0) return c.json({ inserted: 0 }, 200)

  const allowed = await columnsOf(c.env.DB, table)
  const columns = Object.keys(rows[0] ?? {})
  if (columns.length === 0 || columns.some((column) => !allowed.has(column))) {
    return c.json({ error: 'Unknown columns' }, 400)
  }
  const perStatement = Math.max(1, Math.floor(MAX_BOUND_VALUES / columns.length))
  const statements: D1PreparedStatement[] = []
  for (let start = 0; start < rows.length; start += perStatement) {
    const chunk = rows.slice(start, start + perStatement)
    const placeholders = chunk.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ')
    const values = chunk.flatMap((row) => columns.map((column) => row[column] ?? null))
    statements.push(
      c.env.DB.prepare(
        `insert or replace into ${table} (${columns.map((column) => `"${column}"`).join(', ')}) values ${placeholders}`,
      ).bind(...values),
    )
  }
  await c.env.DB.batch(statements)
  return c.json({ inserted: rows.length }, 200)
})
