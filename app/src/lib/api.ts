import type {
  BurstPhotosResponse,
  CreateTagBody,
  EventsResponse,
  NextPhotosResponse,
  TagDto,
  TagsResponse,
  UpdateTagBody,
} from '../../shared/api'
import { noteAiQuota } from './aiStore'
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
  return apiGet<NextPhotosResponse>(`/api/photos/next?${params}`).then((response) => {
    noteAiQuota(response.aiQuota)
    return response
  })
}

/** Les photos d'une rafale encore à trier (ticket n°34). */
export function fetchBurst(burstId: string): Promise<BurstPhotosResponse> {
  return apiGet<BurstPhotosResponse>(`/api/photos/burst/${encodeURIComponent(burstId)}`)
}

/**
 * Mode test : la rafale qui suit `after`, remise à trier là où le tri infini existe
 * (préversion, ordinateur) ; ailleurs, la plus grande encore à trier. Liste vide sinon.
 */
export async function fetchSomeBurst(after?: string): Promise<BurstPhotosResponse> {
  const query = after ? `?after=${encodeURIComponent(after)}` : ''
  const res = await fetch(`/api/dev/burst${query}`, { method: 'POST', cache: 'no-store' })
  if (res.ok) return (await res.json()) as BurstPhotosResponse
  return apiGet<BurstPhotosResponse>('/api/photos/burst')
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

/**
 * Tri infini (mode test, demande du 04/12) : demande au serveur de tout remettre à trier.
 * Renvoie false là où ce mode n'existe pas (production) : on garde alors « Tout est trié ».
 */
export async function recyclePhotos(): Promise<boolean> {
  try {
    const res = await fetch('/api/dev/recycle', { method: 'POST', cache: 'no-store' })
    return res.ok
  } catch {
    return false
  }
}

/** Envoie du JSON à l'API et lit la réponse (erreur si le serveur refuse). */
async function apiSend<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new ApiError(res.status)
  return (await res.json()) as T
}

// ── Tags (ticket n°21) ──────────────────────────────────────────────────────

export const getTags = (all = false) => apiGet<TagsResponse>(all ? '/api/tags?tous=1' : '/api/tags')

export const createTag = (body: CreateTagBody) =>
  apiSend<{ tag: TagDto; created: boolean }>('POST', '/api/tags', body)

export const updateTag = (id: string, changes: UpdateTagBody) =>
  apiSend<{ tag: TagDto }>('PATCH', `/api/tags/${encodeURIComponent(id)}`, changes)

export const mergeTag = (id: string, into: string) =>
  apiSend<{ tag: TagDto }>('POST', `/api/tags/${encodeURIComponent(id)}/merge`, { into })

export const deleteTag = (id: string) =>
  apiSend<{ deleted: string; photos: number }>('DELETE', `/api/tags/${encodeURIComponent(id)}`)
