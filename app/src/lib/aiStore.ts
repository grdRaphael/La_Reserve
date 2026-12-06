import { useSyncExternalStore } from 'react'
import type { AiQuota, AiSuggestions, AnalyzePhotosResponse, PhotoCard } from '../../shared/api'

/**
 * Les suggestions IA (ticket n°43) côté app : celles reçues avec les photos, et celles des
 * photos qu'on fait analyser juste avant de les montrer (la tâche planifiée du serveur n'est
 * peut-être pas encore passée). Garde aussi l'état de l'offre gratuite du jour.
 */
const results = new Map<string, AiSuggestions>()
const requested = new Set<string>()
let quota: AiQuota | null = null
let version = 0
const listeners = new Set<() => void>()

function changed() {
  version += 1
  for (const listener of listeners) listener()
}

/** L'offre gratuite est épuisée et pas encore renouvelée : inutile de redemander. */
function paused(now = Date.now()): boolean {
  return quota?.state === 'paused' && Date.parse(quota.resetsAt) > now
}

export function noteAiQuota(next: AiQuota | null | undefined) {
  if (!next || (next.state === quota?.state && next.resetsAt === quota?.resetsAt)) return
  quota = next
  changed()
}

/** Fait analyser les photos qui ne l'ont pas encore été (une seule demande par photo). */
export async function requestAi(photos: readonly (PhotoCard | null | undefined)[]) {
  if (paused()) return
  const wanted = photos.filter(
    (photo): photo is PhotoCard =>
      !!photo && photo.ai == null && !results.has(photo.id) && !requested.has(photo.id),
  )
  if (wanted.length === 0) return
  for (const photo of wanted) requested.add(photo.id)
  try {
    const res = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photoIds: wanted.slice(0, 8).map((photo) => photo.id) }),
    })
    if (!res.ok) return // IA pas branchée (503) : on trie à la main, sans bruit.
    const body = (await res.json()) as AnalyzePhotosResponse
    for (const [id, suggestions] of Object.entries(body.results)) results.set(id, suggestions)
    // Pas analysée faute de quota : on pourra redemander demain.
    if (body.quota.state === 'paused')
      for (const photo of wanted) if (!body.results[photo.id]) requested.delete(photo.id)
    quota = body.quota
    changed()
  } catch {
    for (const photo of wanted) requested.delete(photo.id)
  }
}

export function aiFor(photo: PhotoCard | null | undefined): AiSuggestions | null {
  if (!photo) return null
  return photo.ai ?? results.get(photo.id) ?? null
}

/** Relit l'écran quand une analyse arrive ou que l'offre gratuite change d'état. */
export function useAiStore(): { version: number; quota: AiQuota | null } {
  const seen = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
    () => 0,
  )
  return { version: seen, quota: paused() ? quota : null }
}

/** Pour les tests. */
export function resetAiStore() {
  results.clear()
  requested.clear()
  quota = null
  version = 0
}
