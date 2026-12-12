import { asc, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { event, gameState, photo, photoSuggestion, photoTag, photoUsage, tag } from '../server/db/schema'
import { createTestDb, drizzleOn, migrationFiles, samplePhoto } from './db-helpers'

type TestDb = ReturnType<typeof createTestDb>

let sqlite: TestDb
let db: ReturnType<typeof drizzleOn>

beforeEach(() => {
  sqlite = createTestDb()
  db = drizzleOn(sqlite)
})

/** Message d'erreur SQLite d'une requête Drizzle refusée (Drizzle l'emballe dans « cause »). */
async function rejection(query: PromiseLike<unknown>): Promise<string> {
  try {
    await query
  } catch (err) {
    const cause = (err as { cause?: Error }).cause
    return cause?.message ?? (err as Error).message
  }
  throw new Error('La requête aurait dû être refusée')
}

/** Lance une requête SQL brute et renvoie l'erreur éventuelle (ou null). */
function sqlError(query: string): string | null {
  try {
    sqlite.exec(query)
    return null
  } catch (err) {
    return (err as Error).message
  }
}

describe('migrations', () => {
  it("s'appliquent dans l'ordre et créent toutes les tables", () => {
    expect(migrationFiles()).toEqual([
      '0000_init.sql',
      '0001_seed_game_state.sql',
      '0002_source_size.sql',
      '0003_global_level.sql',
      '0004_ai_suggestions.sql',
      '0005_accounts.sql',
      '0006_invites.sql',
      '0007_password_resets.sql',
    ])
    const tables = sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map((row) => row.name)
    expect(tables).toEqual([
      'account',
      'ai_subject_stat',
      'ai_usage',
      'event',
      'game_state',
      'invite',
      'password_reset',
      'photo',
      'photo_ai',
      'photo_suggestion',
      'photo_tag',
      'photo_usage',
      'progress',
      'session',
      'tag',
    ])
  })

  it("créent l'unique ligne de l'état du jeu, et pas d'autre", async () => {
    expect(await db.select().from(gameState)).toMatchObject([{ id: 1, tokens: 0 }])
    expect(sqlError('INSERT INTO game_state (id) VALUES (2)')).toMatch(/CHECK constraint failed/)
    expect(sqlError('UPDATE game_state SET tokens = -1')).toMatch(/CHECK constraint failed/)
  })
})

describe('photo', () => {
  it('se crée avec les valeurs par défaut attendues', async () => {
    await db.insert(photo).values(samplePhoto({ id: 'lion-1' }))
    const [saved] = await db.select().from(photo).where(eq(photo.id, 'lion-1'))
    expect(saved?.status).toBe('to_sort')
    expect(saved?.love).toBeNull()
    expect(saved?.createdAt).toBeInstanceOf(Date)
  })

  it("refuse deux fiches pour le même fichier d'origine", async () => {
    await db.insert(photo).values(samplePhoto({ sourcePath: 'dossier/IMG_1' }))
    expect(await rejection(db.insert(photo).values(samplePhoto({ sourcePath: 'dossier/IMG_1' })))).toMatch(
      /UNIQUE constraint failed: photo.source_path/,
    )
  })

  it('refuse un état, un coup de cœur ou une netteté hors des valeurs prévues', async () => {
    await db.insert(photo).values(samplePhoto({ id: 'x' }))
    expect(sqlError("UPDATE photo SET status = 'perdue' WHERE id = 'x'")).toMatch(/photo_status_check/)
    expect(sqlError("UPDATE photo SET love = 5 WHERE id = 'x'")).toMatch(/photo_love_check/)
    expect(sqlError("UPDATE photo SET sharpness = 0 WHERE id = 'x'")).toMatch(/photo_sharpness_check/)
    expect(sqlError("UPDATE photo SET love = 4, sharpness = 3 WHERE id = 'x'")).toBeNull()
  })

  it("sert la file du tri dans l'ordre tiré au hasard, sans les photos déjà triées", async () => {
    await db
      .insert(photo)
      .values([
        samplePhoto({ id: 'c', shuffleRank: 30 }),
        samplePhoto({ id: 'a', shuffleRank: 10 }),
        samplePhoto({ id: 'deja-triee', shuffleRank: 5, status: 'sorted' }),
        samplePhoto({ id: 'b', shuffleRank: 20 }),
      ])
    const queue = await db
      .select({ id: photo.id })
      .from(photo)
      .where(eq(photo.status, 'to_sort'))
      .orderBy(asc(photo.shuffleRank))
      .limit(3)
    expect(queue.map((p) => p.id)).toEqual(['a', 'b', 'c'])
  })

  it("utilise l'index de la file : la photo suivante reste instantanée avec des milliers de photos", () => {
    const plan = sqlite
      .prepare(
        "EXPLAIN QUERY PLAN SELECT id FROM photo WHERE status = 'to_sort' ORDER BY shuffle_rank LIMIT 5",
      )
      .all()
      .map((row) => String(row.detail))
      .join(' ')
    expect(plan).toContain('photo_queue_idx')
    expect(plan).not.toContain('TEMP B-TREE')
  })
})

describe('tags', () => {
  it('refuse deux tags du même type au même nom, même avec des majuscules', async () => {
    await db.insert(tag).values({ id: 'barriere', kind: 'defect', label: 'Barrière' })
    expect(
      await rejection(db.insert(tag).values({ id: 'barriere-2', kind: 'defect', label: 'barrière' })),
    ).toMatch(/UNIQUE constraint failed/)
    // Le même nom reste possible pour un autre type de tag.
    await db.insert(tag).values({ id: 'barriere-libre', kind: 'free', label: 'Barrière' })
  })

  it('lit les cases à cocher comme de vrais booléens', async () => {
    await db.insert(tag).values({ id: 'lion', kind: 'subject', category: 'animals', label: 'Lion' })
    const [lion] = await db.select().from(tag).where(eq(tag.id, 'lion'))
    expect(lion).toMatchObject({ isCustom: false, hidden: false, sortOrder: 0 })
  })

  it("refuse un tag posé sur une photo qui n'existe pas", async () => {
    await db.insert(tag).values({ id: 'lion', kind: 'subject', label: 'Lion' })
    expect(await rejection(db.insert(photoTag).values({ photoId: 'fantome', tagId: 'lion' }))).toMatch(
      /FOREIGN KEY constraint failed/,
    )
  })
})

describe('suppression d’une photo', () => {
  it('retire ses tags, suggestions et usages, mais garde le journal', async () => {
    await db.insert(photo).values(samplePhoto({ id: 'p' }))
    await db.insert(tag).values({ id: 'lion', kind: 'subject', label: 'Lion' })
    await db.insert(photoTag).values({ photoId: 'p', tagId: 'lion' })
    await db.insert(photoSuggestion).values({ photoId: 'p', tagId: 'lion', source: 'folder' })
    await db.insert(photoUsage).values({ photoId: 'p', usage: 'insta', enabled: true })
    await db.insert(event).values({ id: 'e1', type: 'tag.add', photoId: 'p', createdAt: new Date() })

    await db.delete(photo).where(eq(photo.id, 'p'))

    expect(await db.select().from(photoTag)).toEqual([])
    expect(await db.select().from(photoSuggestion)).toEqual([])
    expect(await db.select().from(photoUsage)).toEqual([])
    expect(await db.select().from(event)).toMatchObject([{ id: 'e1', photoId: null }])
  })
})

describe('journal des actions', () => {
  it("n'enregistre qu'une fois une action renvoyée deux fois au retour du réseau", async () => {
    const action = {
      id: '0f8c5a2e-6d3b-4c1a-9e7f-2b4d6a8c0e1f',
      type: 'photo.reject',
      payload: { reason: 'flou' },
      createdAt: new Date('2026-11-29T10:00:00Z'),
    }
    await db.insert(event).values(action).onConflictDoNothing()
    await db.insert(event).values(action).onConflictDoNothing()

    const saved = await db.select().from(event)
    expect(saved).toHaveLength(1)
    expect(saved[0]?.payload).toEqual({ reason: 'flou' })
    expect(saved[0]?.createdAt).toEqual(new Date('2026-11-29T10:00:00Z'))
  })
})
