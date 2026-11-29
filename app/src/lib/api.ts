import type { EventsResponse, NextPhotosResponse } from '../../shared/api'
import type { SendEvents } from './outbox'
import type { FetchBatch } from './photoQueue'

/** Erreur renvoyée par l'API (404, 500…). */
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API error ${status}`)
  }
}

/**
 * Lit une route de l'API en JSON.
 * `acceptedStatuses` : codes d'erreur dont le corps reste utile (ex. 503 pour /api/health).
 */
export async function apiGet<T>(path: string, acceptedStatuses: number[] = []): Promise<T> {
  const res = await fetch(path, { cache: 'no-store' })
  if (!res.ok && !acceptedStatuses.includes(res.status)) throw new ApiError(res.status)
  return (await res.json()) as T
}

/** Lots de photos à trier, pour la file (voir photoQueue.ts). */
export const fetchPhotoBatch: FetchBatch = ({ after, limit }) => {
  const params = new URLSearchParams({ limit: String(limit) })
  if (after !== undefined) params.set('after', String(after))
  return apiGet<NextPhotosResponse>(`/api/photos/next?${params}`)
}

/** Envoie des gestes du tri (pour la boîte d'envoi, voir outbox.ts). */
export const postEvents: SendEvents = async (events) => {
  const res = await fetch('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events }),
  })
  if (!res.ok) throw new ApiError(res.status)
  return (await res.json()) as EventsResponse
}
