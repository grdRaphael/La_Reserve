import { and, asc, desc, eq, type SQL, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import {
  type LibraryChip,
  type LibraryFolder,
  type LibraryGroup,
  type LibraryOverviewResponse,
  type LibraryPhoto,
  type LibraryPhotosResponse,
  libraryPhotosQuery,
  UNTAGGED_KEY,
} from '../../shared/api'
import type { Usage } from '../../shared/constants'
import { getDb } from '../db/client'
import { photo, photoTag, photoUsage } from '../db/schema'
import type { AppEnv } from '../env'
import { signImageUrl } from '../images'
import { validate } from '../validate'

/** Les usages qui ont un dossier dans la galerie (Archive n'en a pas : c'est tout le reste). */
const FOLDER_USAGES = ['expo', 'insta'] as const
const USAGE_LABELS: Record<(typeof FOLDER_USAGES)[number], string> = { expo: 'Expo', insta: 'Insta' }
const LOVE_LABELS: Record<number, string> = { 1: 'Nulle', 2: 'Bof', 3: 'Belle', 4: 'Waouh' }
/** Couleurs des dossiers sans couleur propre (usages, coups de cœur). */
const USAGE_COLORS: Record<(typeof FOLDER_USAGES)[number], string> = { expo: '#7EE2A8', insta: '#FF9FC6' }
const LOVE_COLORS: Record<number, string> = { 1: '#8E8E93', 2: '#B9C3D3', 3: '#7FB7FF', 4: '#F2A93B' }

/** Ordre des vignettes de couverture : les plus aimées, puis les plus nettes, puis les plus anciennes. */
const coverOrder = sql`coalesce(p.love, 0) desc, coalesce(p.sharpness, 0) desc, p.taken_at, p.id`

type GroupRow = {
  key: string
  label: string | null
  color: string | null
  emoji: string | null
  kind: string | null
  n: number
  wow: number | null
  level: number | null
  taken_at: string | null
}
type CoverRow = { grp: string; key: string; thumb_key: string }

/** Ni thème, ni sujet, ni tag libre (même règle que `isTagged` dans l'app). */
const untaggedPhoto = sql`p.category is null and not exists (
  select 1 from photo_tag ut join tag t on t.id = ut.tag_id
  where ut.photo_id = p.id and t.kind in ('subject', 'free'))`

export const libraryRoutes = new Hono<AppEnv>()

/**
 * Les dossiers de la galerie, tous rangements confondus : sujets, sorties, tags, usages et
 * coups de cœur, chacun avec son nombre de photos gardées et trois vignettes.
 */
libraryRoutes.get('/', async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)
  const db = getDb(c.env.DB)

  const [tags, outings, usages, loves, untagged, covers, totals] = await Promise.all([
    db.all<GroupRow>(sql`
      select t.id as key, t.label, t.color, t.emoji, t.kind, count(*) as n,
        sum(p.love = 4) as wow, max(pr.level) as level, null as taken_at
      from photo_tag pt
      join photo p on p.id = pt.photo_id and p.status = 'sorted'
      join tag t on t.id = pt.tag_id and t.hidden = 0
      left join progress pr on pr.tag_id = t.id
      group by t.id
      order by n desc, t.label`),
    db.all<GroupRow>(sql`
      select p.folder as key, null as label, null as color, null as emoji, null as kind, count(*) as n,
        sum(p.love = 4) as wow, null as level, min(p.taken_at) as taken_at
      from photo p where p.status = 'sorted'
      group by p.folder
      order by taken_at, p.folder`),
    db.all<GroupRow>(sql`
      select u.usage as key, null as label, null as color, null as emoji, null as kind, count(*) as n,
        sum(p.love = 4) as wow, null as level, null as taken_at
      from photo_usage u join photo p on p.id = u.photo_id and p.status = 'sorted'
      where u.enabled = 1 and u.usage in ('expo', 'insta')
      group by u.usage`),
    db.all<GroupRow>(sql`
      select cast(p.love as text) as key, null as label, null as color, null as emoji, null as kind,
        count(*) as n, sum(p.love = 4) as wow, null as level, null as taken_at
      from photo p where p.status = 'sorted' and p.love is not null
      group by p.love
      order by p.love desc`),
    db.all<GroupRow>(sql`
      select ${UNTAGGED_KEY} as key, 'Sans tag' as label, '#8D99AE' as color, '🏷️' as emoji, null as kind,
        count(*) as n, sum(p.love = 4) as wow, null as level, null as taken_at
      from photo p where p.status = 'sorted' and ${untaggedPhoto}
      having count(*) > 0`),
    db.all<CoverRow>(sql`
      select grp, key, thumb_key from (
        select 'tag' as grp, pt.tag_id as key, p.thumb_key,
          row_number() over (partition by pt.tag_id order by ${coverOrder}) as rn
        from photo_tag pt join photo p on p.id = pt.photo_id and p.status = 'sorted'
        union all
        select 'outing', p.folder, p.thumb_key,
          row_number() over (partition by p.folder order by ${coverOrder})
        from photo p where p.status = 'sorted'
        union all
        select 'usage', u.usage, p.thumb_key,
          row_number() over (partition by u.usage order by ${coverOrder})
        from photo_usage u join photo p on p.id = u.photo_id and p.status = 'sorted'
        where u.enabled = 1
        union all
        select 'love', cast(p.love as text), p.thumb_key,
          row_number() over (partition by p.love order by ${coverOrder})
        from photo p where p.status = 'sorted' and p.love is not null
        union all
        select 'untagged', ${UNTAGGED_KEY}, p.thumb_key, row_number() over (order by ${coverOrder})
        from photo p where p.status = 'sorted' and ${untaggedPhoto}
      ) where rn <= 3`),
    db.all<{ status: string; n: number }>(
      sql`select status, count(*) as n from photo where status in ('sorted', 'rejected') group by status`,
    ),
  ])

  const coversOf = new Map<string, string[]>()
  for (const row of covers) {
    const id = `${row.grp}:${row.key}`
    coversOf.set(id, [...(coversOf.get(id) ?? []), row.thumb_key])
  }
  const signedCovers = async (grp: string, key: string) =>
    Promise.all((coversOf.get(`${grp}:${key}`) ?? []).map((thumbKey) => signImageUrl(thumbKey, secret)))

  const folder = async (
    group: LibraryGroup,
    coverGroup: string,
    row: GroupRow,
    extra: Partial<LibraryFolder> = {},
  ): Promise<LibraryFolder> => ({
    group,
    key: row.key,
    label: row.label ?? row.key,
    color: row.color,
    emoji: row.emoji,
    count: Number(row.n),
    wow: Number(row.wow ?? 0),
    level: null,
    takenAt: row.taken_at,
    covers: await signedCovers(coverGroup, row.key),
    ...extra,
  })

  const folders = await Promise.all([
    // En tête : ce qu'il reste à compléter.
    ...untagged.map((row) => folder('subject', 'untagged', row)),
    ...tags
      .filter((row) => row.kind === 'subject')
      .map((row) => folder('subject', 'tag', row, { level: Number(row.level ?? 0) })),
    ...outings.map((row) => folder('outing', 'outing', row, { label: outingLabel(row.key) })),
    ...tags.filter((row) => row.kind !== 'subject').map((row) => folder('tag', 'tag', row)),
    ...usages.map((row) => {
      const usage = row.key as (typeof FOLDER_USAGES)[number]
      return folder('usage', 'usage', row, { label: USAGE_LABELS[usage], color: USAGE_COLORS[usage] })
    }),
    ...loves.map((row) =>
      folder('love', 'love', row, {
        label: LOVE_LABELS[Number(row.key)] ?? row.key,
        color: LOVE_COLORS[Number(row.key)] ?? null,
      }),
    ),
  ])

  const total = (status: string) => Number(totals.find((row) => row.status === status)?.n ?? 0)
  const body: LibraryOverviewResponse = { sorted: total('sorted'), rejected: total('rejected'), folders }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/** Nom lisible d'une sortie : « 2024_10_15_EC Lions Zebra » → « EC Lions Zebra ». */
export function outingLabel(folder: string): string {
  const last = folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder
  const label = last
    .replace(/^\d{4}[_-]\d{2}[_-]\d{2}[_ -]*/, '')
    .replace(/_/g, ' ')
    .trim()
  return label || last
}

const hasUsage = (usage: Usage) =>
  sql`exists (select 1 from ${photoUsage} where ${photoUsage.photoId} = ${photo.id}
    and ${photoUsage.usage} = ${usage} and ${photoUsage.enabled} = 1)`

/** Condition SQL d'une puce. */
function chipCondition(chip: LibraryChip): SQL {
  switch (chip) {
    case 'wow':
      return sql`${photo.love} = 4`
    case 'sharp':
      return sql`${photo.sharpness} = 3`
    case 'expo':
      return hasUsage('expo')
    case 'insta':
      return hasUsage('insta')
  }
}

/** Condition SQL d'un dossier. */
function folderCondition(group: LibraryGroup | undefined, key: string | undefined): SQL | undefined {
  if (!group || key === undefined) return undefined
  if (group === 'subject' && key === UNTAGGED_KEY)
    return sql`${photo.id} in (select p.id from photo p where ${untaggedPhoto})`
  switch (group) {
    case 'subject':
    case 'tag':
      return sql`exists (select 1 from ${photoTag} where ${photoTag.photoId} = ${photo.id}
        and ${photoTag.tagId} = ${key})`
    case 'outing':
      return eq(photo.folder, key)
    case 'usage':
      return key === 'expo' || key === 'insta' || key === 'archive' ? hasUsage(key) : sql`0`
    case 'love':
      return eq(photo.love, Number(key))
  }
}

/**
 * Les photos d'un dossier (ou toutes), filtrées par les puces, page par page. Gardées : dans
 * l'ordre de prise de vue ; écartées : les dernières écartées d'abord.
 */
libraryRoutes.get('/photos', validate('query', libraryPhotosQuery), async (c) => {
  const secret = c.env.IMAGE_SIGNING_KEY
  if (!secret) return c.json({ error: 'Images not configured' }, 503)
  const { status, group, key, chips, offset, limit } = c.req.valid('query')
  const db = getDb(c.env.DB)

  const scope = and(eq(photo.status, status), folderCondition(group, key))
  const where = and(scope, ...chips.map(chipCondition))
  const order =
    status === 'rejected'
      ? [desc(photo.sortedAt), asc(photo.id)]
      : [sql`${photo.takenAt} is null`, asc(photo.takenAt), asc(photo.id)]

  const [rows, [counts]] = await Promise.all([
    db
      .select({
        id: photo.id,
        rank: photo.shuffleRank,
        folder: photo.folder,
        takenAt: photo.takenAt,
        width: photo.width,
        height: photo.height,
        burstId: photo.burstId,
        thumbKey: photo.thumbKey,
        displayKey: photo.displayKey,
        category: photo.category,
        love: photo.love,
        sharpness: photo.sharpness,
        sortedAt: photo.sortedAt,
        // Tags et usages dans la même requête : un aller-retour de moins vers la base.
        tagIds: sql<string>`(select json_group_array(${photoTag.tagId}) from ${photoTag}
          where ${photoTag.photoId} = ${photo.id})`,
        usages: sql<string>`(select json_group_array(${photoUsage.usage}) from ${photoUsage}
          where ${photoUsage.photoId} = ${photo.id} and ${photoUsage.enabled} = 1)`,
      })
      .from(photo)
      .where(where)
      .orderBy(...order)
      .limit(limit)
      .offset(offset),
    db
      .select({
        total: sql<number>`sum(${chips.length > 0 ? and(...chips.map(chipCondition)) : sql`1`})`,
        all: sql<number>`count(*)`,
        wow: sql<number>`sum(${chipCondition('wow')})`,
        sharp: sql<number>`sum(${chipCondition('sharp')})`,
        expo: sql<number>`sum(${chipCondition('expo')})`,
        insta: sql<number>`sum(${chipCondition('insta')})`,
      })
      .from(photo)
      .where(scope),
  ])

  const photos: LibraryPhoto[] = await Promise.all(
    rows.map(async ({ thumbKey, displayKey, sortedAt, tagIds, usages, ...row }) => ({
      ...row,
      sortedAt: sortedAt ? sortedAt.getTime() : null,
      thumbUrl: await signImageUrl(thumbKey, secret),
      displayUrl: await signImageUrl(displayKey, secret),
      suggestions: [],
      tagIds: JSON.parse(tagIds) as string[],
      usages: JSON.parse(usages) as Usage[],
    })),
  )

  const total = Number(counts?.total ?? 0)
  const body: LibraryPhotosResponse = {
    photos,
    total,
    nextOffset: offset + rows.length < total ? offset + rows.length : null,
    counts: {
      all: Number(counts?.all ?? 0),
      wow: Number(counts?.wow ?? 0),
      sharp: Number(counts?.sharp ?? 0),
      expo: Number(counts?.expo ?? 0),
      insta: Number(counts?.insta ?? 0),
    },
  }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})
