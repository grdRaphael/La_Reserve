import type { EventsResponse, NextPhotosResponse, PhotoCard, SortEvent } from '../shared/api'
import { SUBJECTS } from '../shared/catalog'
import { freshHistory, type HistoryEntry, pushHistory, removeFromHistory } from '../src/lib/history'
import { Outbox, type OutboxStorage } from '../src/lib/outbox'
import { PhotoQueue } from '../src/lib/photoQueue'
import { countPhoto, type SortSession, startSession, uncountPhoto } from '../src/lib/session'
import {
  categoryOf,
  decide,
  type Gesture,
  gesturesForDraft,
  newDraft,
  rejectGestures,
} from '../src/lib/sortFlow'

/**
 * Un faux téléphone pour les tests au hasard : la vraie file, la vraie boîte d'envoi et la
 * vraie partie, branchées sur la vraie API de test à travers un réseau capricieux. Les gestes
 * suivent ceux de SortScreen.tsx et de la galerie : si leur enchaînement change là-bas, le
 * changer ici aussi.
 */

/** ok : tout passe ; coupé : rien ne part ; réponse perdue : le serveur reçoit, le téléphone
 * croit que non ; lent : les demandes attendent d'être livrées, dans n'importe quel ordre. */
export type NetworkMode = 'ok' | 'coupé' | 'réponse perdue' | 'lent'

type Transit = {
  /** À l'aller, le serveur n'a encore rien reçu ; au retour, il a déjà répondu. */
  leg: 'aller' | 'retour'
  arrive: () => Promise<void>
  cut: () => void
}

export class Network {
  mode: NetworkMode = 'ok'
  private transit: Transit[] = []
  private working = 0

  call<T>(serve: () => Promise<T>): Promise<T> {
    if (this.mode === 'coupé') return Promise.reject(new TypeError('Failed to fetch'))
    const slow = this.mode === 'lent'
    const lost = this.mode === 'réponse perdue'
    return new Promise<T>((resolve, reject) => {
      const cut = () => reject(new TypeError('Failed to fetch'))
      const reach = async () => {
        this.working += 1
        try {
          const answer = await serve()
          if (lost) cut()
          else if (slow) this.transit.push({ leg: 'retour', arrive: async () => resolve(answer), cut })
          else resolve(answer)
        } catch (err) {
          reject(err)
        } finally {
          this.working -= 1
        }
      }
      if (slow) this.transit.push({ leg: 'aller', arrive: reach, cut })
      else void reach()
    })
  }

  /** Une des demandes en route arrive (pas forcément la plus ancienne). */
  async deliver(index: number): Promise<void> {
    const [item] = this.transit.splice(index % Math.max(1, this.transit.length), 1)
    await item?.arrive()
  }

  /**
   * Coupure : le téléphone abandonne tout ce qui était en route. Les réponses sont perdues,
   * mais une demande déjà partie peut encore atteindre le serveur, bien plus tard.
   */
  cut(): void {
    this.mode = 'coupé'
    for (const item of this.transit) item.cut()
    this.transit = this.transit.filter((item) => item.leg === 'aller')
  }

  async deliverAll(): Promise<void> {
    while (this.transit.length > 0) {
      await this.deliver(0)
      await this.settle()
    }
  }

  /** Attend que tout ce qui peut avancer sans nouvelle action ait avancé. */
  async settle(): Promise<void> {
    let quiet = 0
    while (quiet < 3) {
      await new Promise((resolve) => setImmediate(resolve))
      quiet = this.working > 0 ? 0 : quiet + 1
    }
  }
}

export type Server = {
  next: (options: { after?: number; limit: number }) => Promise<NextPhotosResponse>
  events: (events: SortEvent[]) => Promise<EventsResponse>
}

/** Ce qui reste sur le téléphone quand l'app est fermée. */
type Memory = Map<string, string>

const HISTORY_KEY = 'reserve:history'
const SESSION_KEY = 'reserve:session'
let gestureCount = 0

export class Phone {
  readonly queue: PhotoQueue
  readonly outbox: Outbox
  session: SortSession
  /** L'historique que l'écran de tri a en mémoire. */
  history: HistoryEntry[]
  private open = true
  private retries: (() => void)[] = []

  constructor(
    private readonly memory: Memory,
    network: Network,
    server: Server,
    /** Tous les gestes faits, pour vérifier qu'ils arrivent tous au serveur. */
    private readonly recorded: string[],
  ) {
    this.outbox = new Outbox({
      send: (events) => this.whileOpen(network.call(() => server.events(structuredClone(events)))),
      storage: this.storage(),
      schedule: (callback) => void this.retries.push(callback),
      onResponse: () => void this.queue?.sync(),
    })
    this.queue = new PhotoQueue({
      fetchBatch: (options) => this.whileOpen(network.call(() => server.next(options))),
      preload: async () => {},
      treated: this.outbox.treatedPhotos,
      pendingCount: this.outbox.pendingCount,
      schedule: (callback) => void this.retries.push(callback),
      // Petits lots : la file se recharge souvent, comme sur 4 700 photos.
      batchSize: 4,
      refillBelow: 2,
      preloadAhead: 2,
    })
    // L'écran de tri écoute la file tant qu'il est ouvert.
    this.queue.subscribe(() => {})
    this.history = this.storedHistory()
    const session = memory.get(SESSION_KEY)
    this.session = session ? (JSON.parse(session) as SortSession) : startSession(null, 0, 0)
    void this.outbox.flush()
    void this.queue.start()
  }

  /** L'app est fermée d'un coup : plus aucune réponse ne lui parvient, elle n'écrit plus rien. */
  kill(): void {
    this.open = false
  }

  /** L'iPhone annonce que la connexion est revenue (usePhotoQueue.ts et sortSession.ts). */
  online(): void {
    void this.outbox.flush()
    void this.queue.sync()
  }

  /** Les nouvelles tentatives prévues par la boîte d'envoi et la file ont lieu. */
  retry(): void {
    for (const callback of this.retries.splice(0)) callback()
  }

  get current(): PhotoCard | null {
    return this.queue.getState().current
  }

  /** Garder la photo : `mates` sont les photos de sa rafale qui partent à la corbeille avec elle. */
  keep(subjectIds: string[], loved: boolean, mates: string[] = []): void {
    const photo = this.current
    if (!photo) return
    const draft = {
      ...newDraft(photo.id, photo),
      subjects: subjectIds.map((id) => ({ id, via: 'search' as const })),
    }
    const decided = decide(draft, loved ? 'love' : 'keep', categoryOf(draft, [...SUBJECTS]) ?? 'landscapes')
    if (!decided) return
    for (const gesture of gesturesForDraft(decided)) this.record(gesture)
    this.finish(photo, { rejected: false, love: decided.love, subjectIds }, mates)
  }

  reject(mates: string[] = []): void {
    const photo = this.current
    if (!photo) return
    for (const gesture of rejectGestures(photo.id)) this.record(gesture)
    this.finish(photo, { rejected: true, love: null, subjectIds: [] }, mates)
  }

  /** Annuler la dernière photo (SortScreen, `reopen`). */
  undo(): HistoryEntry | undefined {
    const entry = this.history[0]
    if (!entry) return undefined
    this.record({ type: 'photo.reset', photoId: entry.photo.id })
    for (const photoId of entry.burstRejected ?? []) this.record({ type: 'photo.restore', photoId })
    if (entry.burstRejected) this.queue.forget(entry.burstRejected)
    this.saveHistory(removeFromHistory(this.history, entry.photo.id))
    if (entry.session) this.saveSession(uncountPhoto(this.session, entry.session, 0))
    this.queue.reopen(entry.photo)
    return entry
  }

  /** Galerie : écarter une photo déjà triée. */
  rejectFromGallery(photoId: string): void {
    this.record({ type: 'photo.reject', photoId })
  }

  /** Corbeille : remettre une photo dans le tri. */
  restoreFromTrash(photo: PhotoCard, alreadyFiled: boolean): void {
    this.record({ type: 'photo.restore', photoId: photo.id })
    const entry = this.history.find((item) => item.photo.id === photo.id)
    this.saveHistory(removeFromHistory(this.history, photo.id))
    if (alreadyFiled) return
    if (entry?.session) this.saveSession(uncountPhoto(this.session, entry.session, 0))
    this.queue.putBack(photo)
  }

  private finish(photo: PhotoCard, session: NonNullable<HistoryEntry['session']>, mates: string[]): void {
    for (const photoId of mates) this.record({ type: 'photo.reject', photoId })
    if (mates.length > 0) this.queue.discard(mates)
    this.saveHistory(
      pushHistory(this.history, {
        photo,
        emoji: '',
        summary: '',
        at: 0,
        session,
        burstRejected: mates.length > 0 ? mates : undefined,
      }),
    )
    this.saveSession(countPhoto(this.session, session, 0))
    this.queue.complete()
  }

  private record(gesture: Gesture): void {
    gestureCount += 1
    const id = `00000000-0000-4000-8000-${String(gestureCount).padStart(12, '0')}`
    this.recorded.push(id)
    this.outbox.add({ ...gesture, id, createdAt: 1_795_000_000_000 + gestureCount } as SortEvent)
  }

  private storedHistory(): HistoryEntry[] {
    return freshHistory(JSON.parse(this.memory.get(HISTORY_KEY) ?? '[]') as HistoryEntry[])
  }

  private saveHistory(history: HistoryEntry[]): void {
    this.history = history
    this.memory.set(HISTORY_KEY, JSON.stringify(history))
  }

  private saveSession(session: SortSession): void {
    this.session = session
    this.memory.set(SESSION_KEY, JSON.stringify(session))
  }

  private storage(): OutboxStorage {
    return {
      getItem: (key) => this.memory.get(key) ?? null,
      setItem: (key, value) => {
        if (this.open) this.memory.set(key, value)
      },
    }
  }

  /** Une app fermée ne reçoit plus rien : la promesse reste en suspens pour toujours. */
  private whileOpen<T>(answer: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      answer.then(
        (value) => this.open && resolve(value),
        (err) => this.open && reject(err),
      )
    })
  }
}
