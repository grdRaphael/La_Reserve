import type { EventsResponse, SortEvent } from '../../shared/api'

/** Envoie un lot de gestes à l'API (POST /api/events). */
export type SendEvents = (events: SortEvent[]) => Promise<EventsResponse>

/** Où la boîte d'envoi est gardée (localStorage dans l'app, une Map dans les tests). */
export type OutboxStorage = Pick<Storage, 'getItem' | 'setItem'>

export type OutboxOptions = {
  send: SendEvents
  storage: OutboxStorage
  key?: string
  /** Planification des nouvelles tentatives (remplacée dans les tests). */
  schedule?: (callback: () => void, delayMs: number) => void
  /** Appelé à chaque réponse du serveur (paliers franchis, tokens : tickets suivants). */
  onResponse?: (response: EventsResponse) => void
}

export type OutboxState = {
  /** Gestes pas encore reçus par le serveur. */
  pending: number
  sending: boolean
  /** Dernière erreur d'envoi (réseau coupé…), effacée au prochain envoi réussi. */
  error: string | null
}

const BATCH_SIZE = 100
const MAX_RETRY_DELAY_MS = 60_000

/**
 * Boîte d'envoi des gestes du tri. Chaque geste est d'abord rangé sur le téléphone, puis
 * envoyé. Si l'envoi échoue (métro, montagne…), il est retenté de plus en plus tard, et
 * dès que la connexion revient. Rien n'est perdu, même si l'app est fermée entre-temps :
 * la boîte est relue au prochain lancement. Le serveur reconnaît un geste déjà reçu
 * (identifiant unique), donc le renvoyer ne pose jamais de problème.
 */
export class Outbox {
  private readonly send: SendEvents
  private readonly storage: OutboxStorage
  private readonly key: string
  private readonly schedule: (callback: () => void, delayMs: number) => void
  private readonly onResponse?: (response: EventsResponse) => void

  private events: SortEvent[]
  private flushing: Promise<void> | null = null
  private retryDelay = 1000
  private retryScheduled = false
  private listeners = new Set<() => void>()
  private state: OutboxState

  constructor(options: OutboxOptions) {
    this.send = options.send
    this.storage = options.storage
    this.key = options.key ?? 'reserve:outbox'
    this.schedule = options.schedule ?? ((callback, delay) => setTimeout(callback, delay))
    this.onResponse = options.onResponse
    this.events = this.load()
    this.state = { pending: this.events.length, sending: false, error: null }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): OutboxState => this.state

  /** Nombre de gestes que le serveur n'a pas encore confirmés. */
  pendingCount = (): number => this.events.length

  /**
   * Photos gardées ou écartées dont le geste n'est pas encore confirmé. Une photo annulée
   * depuis n'en fait plus partie : elle est de nouveau à trier.
   */
  treatedPhotos = (): Set<string> => {
    const states = new Map<string, { sorted: boolean; rejected: boolean }>()
    for (const { type, photoId } of this.events) {
      const state = states.get(photoId) ?? { sorted: false, rejected: false }
      if (type === 'photo.complete') states.set(photoId, { ...state, sorted: true })
      else if (type === 'photo.reject') states.set(photoId, { ...state, rejected: true })
      else if (type === 'photo.restore') states.set(photoId, { ...state, rejected: false })
      else if (type === 'photo.reset') states.set(photoId, { sorted: false, rejected: false })
    }
    return new Set([...states].filter(([, state]) => state.sorted || state.rejected).map(([id]) => id))
  }

  /** Range un geste et l'envoie dès que possible. */
  add(event: SortEvent): void {
    this.events.push(event)
    this.save()
    void this.flush()
  }

  /** Envoie tout ce qui attend (par lots de 100). */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing
    if (this.events.length === 0) return Promise.resolve()
    this.update({ sending: true })
    this.flushing = (async () => {
      try {
        while (this.events.length > 0) {
          const batch = this.events.slice(0, BATCH_SIZE)
          const response = await this.send(batch)
          // Appliqué, déjà reçu ou refusé (photo supprimée…) : dans tous les cas, le serveur
          // a tranché, le geste quitte la boîte. Seule une panne réseau ou serveur le garde.
          const done = new Set(response.results.map((result) => result.id))
          this.events = this.events.filter((event) => !done.has(event.id))
          this.save()
          this.retryDelay = 1000
          this.update({ error: null })
          this.onResponse?.(response)
          if (done.size === 0) break
        }
      } catch (err) {
        this.update({ error: err instanceof Error ? err.message : String(err) })
        this.retryLater()
      } finally {
        this.flushing = null
        this.update({ sending: false })
      }
    })()
    return this.flushing
  }

  private retryLater() {
    if (this.retryScheduled) return
    this.retryScheduled = true
    const delay = this.retryDelay
    this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_DELAY_MS)
    this.schedule(() => {
      this.retryScheduled = false
      void this.flush()
    }, delay)
  }

  private load(): SortEvent[] {
    try {
      const raw = this.storage.getItem(this.key)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? (parsed as SortEvent[]) : []
    } catch {
      return []
    }
  }

  private save() {
    try {
      this.storage.setItem(this.key, JSON.stringify(this.events))
    } catch {
      // Stockage plein ou indisponible : les gestes restent en mémoire jusqu'à l'envoi.
    }
    this.update({ pending: this.events.length })
  }

  private update(patch: Partial<OutboxState>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }
}
