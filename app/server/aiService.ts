import type { AiQuota, AiSuggestions } from '../shared/api'
import {
  AI_MODEL,
  cosine,
  DAILY_NEURON_BUDGET,
  decodeVector,
  embed,
  encodeVector,
  isQuotaError,
  neuronsFor,
  nextQuotaReset,
  scoreEmbedding,
  subjectQuery,
  toDataUri,
  utcDay,
} from './ai'
import type { Env } from './env'
import { DemoReadOnlyError } from './storageGuard'

/**
 * Le côté « base et réseau » des suggestions IA (ticket n°43) : analyse des photos,
 * garde-fou de l'offre gratuite, et scores des sujets. Les calculs purs sont dans ai.ts.
 */

/** Photos envoyées au modèle par appel (petites miniatures : peu de temps de calcul). */
const BATCH = 6
/** Le cache des descriptions de sujets dans R2. */
const SUBJECT_VECTORS_KEY = 'ai/subject-vectors.json'

type SubjectVector = { id: string; prompt: string; vector: Float32Array }
type StoredSubjects = { model: string; items: { id: string; prompt: string; vector: string }[] }

let memory: { key: string; items: SubjectVector[] } | null = null

async function usageToday(env: Env, now: Date): Promise<{ tokens: number; exhausted: boolean }> {
  const row = await env.DB.prepare('select tokens, exhausted_at as exhaustedAt from ai_usage where day = ?1')
    .bind(utcDay(now))
    .first<{ tokens: number; exhaustedAt: number | null }>()
  return { tokens: row?.tokens ?? 0, exhausted: row?.exhaustedAt != null }
}

async function addUsage(env: Env, now: Date, tokens: number, exhausted: boolean) {
  await env.DB.prepare(
    `insert into ai_usage (day, tokens, exhausted_at) values (?1, ?2, ?3)
     on conflict(day) do update set tokens = tokens + excluded.tokens,
       exhausted_at = coalesce(ai_usage.exhausted_at, excluded.exhausted_at)`,
  )
    .bind(utcDay(now), tokens, exhausted ? now.getTime() : null)
    .run()
}

/** L'IA peut-elle encore travailler aujourd'hui sans sortir de l'offre gratuite ? */
export async function aiQuota(env: Env, now = new Date()): Promise<AiQuota> {
  const usage = await usageToday(env, now)
  const paused = usage.exhausted || neuronsFor(usage.tokens) >= DAILY_NEURON_BUDGET
  return { state: paused ? 'paused' : 'ok', resetsAt: nextQuotaReset(now).toISOString() }
}

/**
 * Les vecteurs des sujets visibles, gardés dans R2 : seuls les sujets nouveaux ou renommés
 * repassent par l'IA (quelques tokens). Rend null si l'IA est en pause et qu'il en manque.
 */
async function subjectVectors(env: Env, ai: Ai, now: Date): Promise<SubjectVector[] | null> {
  const { results: tags } = await env.DB.prepare(
    "select id, label from tag where kind = 'subject' and hidden = 0 order by id",
  ).all<{ id: string; label: string }>()
  const wanted = tags.map((tag) => ({ id: tag.id, prompt: subjectQuery(tag) }))
  const key = wanted.map((entry) => `${entry.id}=${entry.prompt}`).join('|')
  if (memory?.key === key) return memory.items

  const object = await env.PHOTOS.get(SUBJECT_VECTORS_KEY)
  const stored: StoredSubjects | null = object ? await object.json<StoredSubjects>().catch(() => null) : null
  const known = new Map(
    (stored?.model === AI_MODEL ? stored.items : []).map((item) => [
      `${item.id}=${item.prompt}`,
      item.vector,
    ]),
  )
  const missing = wanted.filter((entry) => !known.has(`${entry.id}=${entry.prompt}`))
  if (missing.length > 0) {
    if ((await aiQuota(env, now)).state === 'paused') return null
    const result = await embed(
      ai,
      missing.map((entry) => entry.prompt),
    )
    await addUsage(env, now, result.tokens, false)
    missing.forEach((entry, index) => {
      const vector = result.vectors[index]
      if (vector) known.set(`${entry.id}=${entry.prompt}`, encodeVector(vector))
    })
    const items = wanted.flatMap((entry) => {
      const vector = known.get(`${entry.id}=${entry.prompt}`)
      return vector ? [{ ...entry, vector }] : []
    })
    // Ce fichier évite seulement de recalculer : s'il ne peut pas être rangé (démonstration en
    // lecture seule), l'analyse continue, et la tâche planifiée le rangera.
    try {
      await env.PHOTOS.put(
        SUBJECT_VECTORS_KEY,
        JSON.stringify({ model: AI_MODEL, items } satisfies StoredSubjects),
        { httpMetadata: { contentType: 'application/json' } },
      )
    } catch (error) {
      if (!(error instanceof DemoReadOnlyError)) throw error
    }
  }
  const items = wanted.flatMap((entry) => {
    const vector = known.get(`${entry.id}=${entry.prompt}`)
    return vector ? [{ ...entry, vector: decodeVector(vector) }] : []
  })
  memory = { key, items }
  return items
}

async function subjectMeans(env: Env): Promise<Map<string, { mean: number; count: number }>> {
  const { results } = await env.DB.prepare('select tag_id as tagId, sum, count from ai_subject_stat').all<{
    tagId: string
    sum: number
    count: number
  }>()
  return new Map(
    results.map((row) => [row.tagId, { mean: row.count ? row.sum / row.count : 0, count: row.count }]),
  )
}

/** Les suggestions IA des photos déjà analysées (les autres sont absentes du résultat). */
export async function aiSuggestionsFor(
  env: Env,
  photoIds: readonly string[],
  now = new Date(),
): Promise<Record<string, AiSuggestions>> {
  const ai = env.AI
  if (!ai || photoIds.length === 0) return {}
  const placeholders = photoIds.map((_, index) => `?${index + 1}`).join(', ')
  const { results: rows } = await env.DB.prepare(
    `select photo_id as photoId, embedding from photo_ai where model = '${AI_MODEL}' and photo_id in (${placeholders})`,
  )
    .bind(...photoIds)
    .all<{ photoId: string; embedding: string }>()
  if (rows.length === 0) return {}
  const [subjects, means] = await Promise.all([subjectVectors(env, ai, now), subjectMeans(env)])
  if (!subjects) return {}
  return Object.fromEntries(
    rows.map((row) => [row.photoId, scoreEmbedding(decodeVector(row.embedding), subjects, means)]),
  )
}

/**
 * Analyse les photos pas encore vues par l'IA, dans la limite de l'offre gratuite du jour.
 * Ne lève jamais d'erreur : en cas de souci, les photos restent à analyser plus tard.
 */
export async function analyzePhotos(
  env: Env,
  photoIds: readonly string[],
  now = new Date(),
): Promise<{ analyzed: number; quota: AiQuota }> {
  const ai = env.AI
  let quota = await aiQuota(env, now)
  if (!ai || photoIds.length === 0 || quota.state === 'paused') return { analyzed: 0, quota }

  const placeholders = photoIds.map((_, index) => `?${index + 1}`).join(', ')
  const { results: pending } = await env.DB.prepare(
    `select p.id, p.thumb_key as thumbKey from photo p
     left join photo_ai a on a.photo_id = p.id and a.model = '${AI_MODEL}'
     where a.photo_id is null and p.id in (${placeholders})`,
  )
    .bind(...photoIds)
    .all<{ id: string; thumbKey: string }>()
  if (pending.length === 0) return { analyzed: 0, quota }

  let analyzed = 0
  try {
    const subjects = await subjectVectors(env, ai, now)
    if (!subjects) return { analyzed: 0, quota: await aiQuota(env, now) }
    for (let at = 0; at < pending.length; at += BATCH) {
      quota = await aiQuota(env, now)
      if (quota.state === 'paused') break
      const batch = pending.slice(at, at + BATCH)
      const images = await Promise.all(
        batch.map(async (photo) => {
          const object = await env.PHOTOS.get(photo.thumbKey)
          if (!object) return null
          const mime = object.httpMetadata?.contentType ?? 'image/webp'
          return toDataUri(new Uint8Array(await object.arrayBuffer()), mime)
        }),
      )
      const ready = batch.flatMap((photo, index) => {
        const image = images[index]
        return image ? [{ photo, image }] : []
      })
      if (ready.length === 0) continue
      const result = await embed(
        ai,
        ready.map(({ image }) => [{ type: 'image_url' as const, image_url: { url: image } }]),
      )
      await addUsage(env, now, result.tokens, false)

      // Similarité de chaque sujet, ajoutée aux moyennes (correction des sujets « aimants »).
      const sums = new Map<string, { sum: number; count: number }>()
      const statements: D1PreparedStatement[] = []
      ready.forEach(({ photo }, index) => {
        const vector = result.vectors[index]
        if (!vector) return
        analyzed += 1
        statements.push(
          env.DB.prepare(
            'insert or replace into photo_ai (photo_id, model, embedding, analyzed_at) values (?1, ?2, ?3, ?4)',
          ).bind(photo.id, AI_MODEL, encodeVector(vector), now.getTime()),
        )
        const image = Float32Array.from(vector)
        for (const subject of subjects) {
          const similarity = cosine(image, subject.vector)
          const entry = sums.get(subject.id) ?? { sum: 0, count: 0 }
          entry.sum += similarity
          entry.count += 1
          sums.set(subject.id, entry)
        }
      })
      for (const [tagId, entry] of sums) {
        statements.push(
          env.DB.prepare(
            `insert into ai_subject_stat (tag_id, sum, count) values (?1, ?2, ?3)
             on conflict(tag_id) do update set sum = sum + excluded.sum, count = count + excluded.count`,
          ).bind(tagId, entry.sum, entry.count),
        )
      }
      if (statements.length > 0) await env.DB.batch(statements)
    }
  } catch (error) {
    if (isQuotaError(error)) await addUsage(env, now, 0, true)
    else console.error('Analyse IA impossible', error)
  }
  return { analyzed, quota: await aiQuota(env, now) }
}

/** Tâche planifiée : avance l'analyse des photos en attente (les prochaines à trier d'abord). */
export async function analyzeBacklog(env: Env, limit = 24, now = new Date()) {
  if (!env.AI) return { analyzed: 0 }
  const { results } = await env.DB.prepare(
    `select p.id from photo p left join photo_ai a on a.photo_id = p.id and a.model = '${AI_MODEL}'
     where a.photo_id is null
     order by case when p.status = 'to_sort' then 0 else 1 end, p.shuffle_rank limit ?1`,
  )
    .bind(limit)
    .all<{ id: string }>()
  return analyzePhotos(
    env,
    results.map((row) => row.id),
    now,
  )
}
