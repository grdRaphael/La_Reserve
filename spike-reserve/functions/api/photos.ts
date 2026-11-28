import type { Env } from '../../shared/types'

// Index des photos gardé en mémoire tant que l'instance du Worker vit.
let cachedIndex: { keys: string[]; loadedAt: number } | null = null
const INDEX_TTL_MS = 60_000

async function loadIndex(env: Env): Promise<string[]> {
  if (cachedIndex && Date.now() - cachedIndex.loadedAt < INDEX_TTL_MS) return cachedIndex.keys
  const obj = await env.PHOTOS.get('index.json')
  const keys: string[] = obj ? ((await obj.json()) as { keys: string[] }).keys : []
  cachedIndex = { keys, loadedAt: Date.now() }
  return keys
}

/**
 * GET /api/photos?count=20
 * Renvoie un lot de photos tirées au hasard (tirage sans remise dans le lot).
 * Dans la vraie app, ce tirage se fera dans D1 en excluant les photos déjà triées.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const started = Date.now()
  const url = new URL(request.url)
  const count = Math.min(Math.max(Number(url.searchParams.get('count')) || 20, 1), 100)

  const keys = await loadIndex(env)
  const pool = keys.slice()
  const batch: string[] = []
  while (batch.length < count && pool.length > 0) {
    const i = Math.floor(Math.random() * pool.length)
    batch.push(pool[i])
    pool[i] = pool[pool.length - 1]
    pool.pop()
  }

  return Response.json(
    {
      total: keys.length,
      photos: batch.map((key) => ({ key, url: `/img/${key}` })),
      serverMs: Date.now() - started,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
