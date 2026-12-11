import type { NextPhotosResponse, PhotoCard } from '../../shared/api'

/** Demande un lot de photos à l'API, après le rang `after` (ou depuis le début). */
export type FetchBatch = (options: { after?: number; limit: number }) => Promise<NextPhotosResponse>
/** Télécharge et décode une image, pour qu'elle s'affiche sans attendre. */
export type Preload = (url: string) => Promise<void>

export type QueueOptions = {
  fetchBatch: FetchBatch
  preload: Preload
  now?: () => number
  /** Photos préchargées à l'avance (5 : leçon du spike, 3 ne suffisaient pas en Wi-Fi). */
  preloadAhead?: number
  /** On redemande un lot dès qu'il reste moins de photos que ça en réserve. */
  refillBelow?: number
  batchSize?: number
  /** Marge avant l'expiration d'un lien signé : en dessous, on redemande des liens neufs. */
  renewMarginMs?: number
  /** Photos déjà traitées dont le geste n'est pas encore arrivé au serveur (boîte d'envoi). */
  isPending?: (photoId: string) => boolean
  /** Nombre de ces gestes en attente : le compteur « reste X photos » en tient compte. */
  pendingCount?: () => number
}

export type QueueState = {
  current: PhotoCard | null
  next: PhotoCard | null
  /** Photos encore à trier sur le serveur, à la dernière réponse. */
  remaining: number
  loading: boolean
  error: string | null
}

/** Date d'expiration d'un lien signé (paramètre `exp`), ou Infinity si absente. */
export function linkExpiry(url: string): number {
  const exp = new URL(url, 'https://reserve.local').searchParams.get('exp')
  return exp ? Number(exp) : Number.POSITIVE_INFINITY
}

/**
 * File des photos à trier. Garde une réserve de photos, en précharge les prochaines
 * (téléchargées et décodées : elles s'affichent instantanément), redemande un lot avant
 * d'être à court, ne montre jamais deux fois la même photo, et renouvelle les liens
 * signés avant qu'ils n'expirent (par exemple si l'app reste ouverte toute une nuit).
 */
export class PhotoQueue {
  private readonly fetchBatch: FetchBatch
  private readonly preload: Preload
  private readonly now: () => number
  private readonly preloadAhead: number
  private readonly refillBelow: number
  private readonly batchSize: number
  private readonly renewMarginMs: number
  private readonly isPending: (photoId: string) => boolean
  private readonly pendingCount: () => number

  private buffer: PhotoCard[] = []
  private shown = new Set<string>()
  /** Photos triées ou écartées pendant cette session : elles ne reviennent jamais. */
  private handled = new Set<string>()
  /** Photos d'une rafale gardées exprès : elles se suivent sans être écartées l'une de l'autre. */
  private together = new Set<string>()
  private ready = new Set<string>()
  private preloading = new Set<string>()
  private cursor: number | undefined
  private refilling: Promise<void> | null = null
  private renewing = false
  private starting: Promise<void> | null = null
  private listeners = new Set<() => void>()
  private state: QueueState = { current: null, next: null, remaining: 0, loading: true, error: null }

  constructor(options: QueueOptions) {
    this.fetchBatch = options.fetchBatch
    this.preload = options.preload
    this.now = options.now ?? Date.now
    this.preloadAhead = options.preloadAhead ?? 5
    this.refillBelow = options.refillBelow ?? 10
    this.batchSize = options.batchSize ?? 20
    this.renewMarginMs = options.renewMarginMs ?? 60 * 60 * 1000
    this.isPending = options.isPending ?? (() => false)
    this.pendingCount = options.pendingCount ?? (() => 0)
  }

  /** Pour React (useSyncExternalStore). */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): QueueState => this.state

  /** La photo est-elle déjà téléchargée et décodée ? */
  isReady(photo: PhotoCard | null): boolean {
    return photo !== null && this.ready.has(photo.displayUrl)
  }

  /** Démarre la file (une seule fois, même si l'écran est monté deux fois). */
  start(): Promise<void> {
    this.starting ??= this.refill().then(() => this.promote())
    return this.starting
  }

  /**
   * Nouveau tour (mode test « tri infini », demande du 04/12) : le serveur a remis toutes les
   * photos à trier ; la file oublie ce qu'elle a déjà montré ou traité et repart du début.
   */
  restart(): Promise<void> {
    this.buffer = []
    this.shown = new Set()
    this.handled = new Set()
    this.cursor = undefined
    this.update({ current: null, next: null, loading: true, error: null })
    this.starting = this.refill().then(() => this.promote())
    return this.starting
  }

  /** Passe à la photo suivante, sans rien décider pour la photo actuelle (elle reviendra). */
  advance(): PhotoCard | null {
    this.promote()
    return this.state.current
  }

  /**
   * La photo actuelle est traitée (gardée ou écartée) : elle quitte la file pour de bon,
   * le compteur baisse d'une photo, et on passe à la suivante.
   */
  complete(): PhotoCard | null {
    const current = this.state.current
    if (current) {
      this.handled.add(current.id)
      this.update({ remaining: Math.max(0, this.state.remaining - 1) })
    }
    return this.advance()
  }

  /**
   * Fait revenir une photo déjà traitée (annuler, ticket n°22) : elle redevient la photo
   * affichée, la photo en cours repasse juste derrière, et le compteur remonte d'une photo.
   */
  reopen(photo: PhotoCard): void {
    this.handled.delete(photo.id)
    this.shown.add(photo.id)
    const current = this.state.current
    this.buffer = this.buffer.filter((queued) => queued.id !== photo.id)
    if (current && current.id !== photo.id) this.buffer.unshift(current)
    this.update({ current: photo, next: this.buffer[0] ?? null, remaining: this.state.remaining + 1 })
    this.preloadAheadOfTime()
  }

  /**
   * Rafales (ticket n°34) : la photo choisie comme la meilleure de sa rafale prend la place de
   * la photo affichée, qui repasse juste derrière (elle reviendra si rien n'est décidé).
   */
  replaceCurrent(photo: PhotoCard): void {
    const current = this.state.current
    if (!current || current.id === photo.id) return
    this.shown.add(photo.id)
    this.buffer = this.buffer.filter((queued) => queued.id !== photo.id)
    this.buffer.unshift(current)
    this.arrange(photo)
    this.update({ current: photo, next: this.buffer[0] ?? null })
    this.preloadAheadOfTime()
  }

  /**
   * Les photos d'une rafale gardées en plus de la meilleure (retour du 11/12) : elles passent
   * juste après la photo affichée, l'une derrière l'autre, pour être triées chacune.
   */
  putNext(photos: PhotoCard[]): void {
    const ids = new Set(photos.map((photo) => photo.id))
    const fresh = photos.filter((photo) => !this.handled.has(photo.id) && photo.id !== this.state.current?.id)
    if (fresh.length === 0) return
    for (const photo of fresh) {
      this.shown.add(photo.id)
      this.together.add(photo.id)
    }
    this.buffer = [...fresh, ...this.buffer.filter((queued) => !ids.has(queued.id))]
    this.update({ next: this.buffer[0] ?? null })
    this.preloadAheadOfTime()
  }

  /**
   * Les autres photos d'une rafale partent à la corbeille avec la meilleure (ticket n°34) :
   * elles quittent la file pour de bon et le compteur baisse d'autant.
   */
  discard(ids: string[]): void {
    const fresh = ids.filter((id) => !this.handled.has(id) && id !== this.state.current?.id)
    if (fresh.length === 0) return
    for (const id of fresh) this.handled.add(id)
    const gone = new Set(fresh)
    this.buffer = this.buffer.filter((queued) => !gone.has(queued.id))
    this.update({ next: this.buffer[0] ?? null, remaining: Math.max(0, this.state.remaining - fresh.length) })
    this.preloadAheadOfTime()
  }

  /** Annuler une rafale (ticket n°34) : ses photos écartées pourront revenir dans la file. */
  forget(ids: string[]): void {
    const back = ids.filter((id) => this.handled.has(id))
    for (const id of back) {
      this.handled.delete(id)
      this.shown.delete(id)
    }
    if (back.length > 0) this.update({ remaining: this.state.remaining + back.length })
  }

  /** À appeler quand l'app revient au premier plan : renouvelle les liens bientôt expirés. */
  async renewIfStale(): Promise<void> {
    const limit = this.now() + this.renewMarginMs
    const stale = this.buffer.some((photo) => linkExpiry(photo.displayUrl) < limit)
    if (!stale || this.renewing) return
    this.renewing = true
    try {
      await this.renewLinks()
    } finally {
      this.renewing = false
    }
  }

  private async renewLinks(): Promise<void> {
    // Un lot en cours de chargement porterait d'anciens liens : on attend qu'il arrive.
    if (this.refilling) await this.refilling
    // Les photos de la réserve sont redemandées avec des liens neufs, au même endroit de la file.
    const first = this.buffer[0]
    this.buffer = []
    this.cursor = first ? first.rank - 1 : this.cursor
    await this.refill()
    this.update({ next: this.buffer[0] ?? null })
    this.preloadAheadOfTime()
  }

  private promote() {
    this.arrange(this.state.current)
    const current = this.buffer.shift() ?? null
    if (current) this.shown.add(current.id)
    this.arrange(current)
    this.update({ current, next: this.buffer[0] ?? null })
    this.preloadAheadOfTime()
    if (this.buffer.length < this.refillBelow) void this.refill().then(() => this.afterBackgroundRefill())
    void this.renewIfStale()
  }

  private afterBackgroundRefill() {
    // La file était vide : la première photo du nouveau lot devient la photo affichée.
    if (!this.state.current && this.buffer.length > 0) {
      this.promote()
      return
    }
    this.arrange(this.state.current)
    this.update({ next: this.buffer[0] ?? null })
    this.preloadAheadOfTime()
  }

  private refill(): Promise<void> {
    if (this.refilling) return this.refilling
    this.update({ loading: true })
    this.refilling = (async () => {
      try {
        let batch = await this.fetchBatch({ after: this.cursor, limit: this.batchSize })
        let wrapped = false
        if (batch.photos.length === 0 && this.cursor !== undefined && batch.remaining > 0) {
          // Fin des rangs atteinte mais il reste des photos (passées sans être triées, ou
          // sorties de la corbeille) : on repart du début de la file.
          wrapped = true
          batch = await this.fetchBatch({ limit: this.batchSize })
        }
        let fresh = this.newPhotos(batch.photos)
        if (wrapped && fresh.length === 0 && batch.photos.length > 0) {
          // Toutes déjà vues pendant cette session : on commence un nouveau tour.
          this.shown = new Set(this.state.current ? [this.state.current.id] : [])
          fresh = this.newPhotos(batch.photos)
        }
        if (batch.photos.length > 0) this.cursor = Math.max(...batch.photos.map((photo) => photo.rank))
        this.buffer.push(...fresh)
        this.update({ remaining: Math.max(0, batch.remaining - this.pendingCount()), error: null })
      } catch (err) {
        this.update({ error: err instanceof Error ? err.message : String(err) })
      } finally {
        this.refilling = null
        this.update({ loading: false })
      }
    })()
    return this.refilling
  }

  /** Photos du lot ni déjà en réserve, ni déjà montrées, ni déjà traitées. */
  private newPhotos(photos: PhotoCard[]): PhotoCard[] {
    const queued = new Set(this.buffer.map((photo) => photo.id))
    return photos.filter(
      (photo) =>
        !queued.has(photo.id) &&
        !this.shown.has(photo.id) &&
        !this.handled.has(photo.id) &&
        !this.isPending(photo.id),
    )
  }

  /**
   * Range la réserve pour ne jamais montrer deux photos de la même rafale à la suite :
   * si la photo qui vient appartient à la même rafale que la précédente, on fait passer
   * devant la première photo d'une autre rafale (s'il y en a une).
   */
  private arrange(previous: PhotoCard | null) {
    for (let i = 0; i < this.buffer.length; i++) {
      const before = i === 0 ? previous : this.buffer[i - 1]
      const photo = this.buffer[i]
      if (!before?.burstId || photo?.burstId !== before.burstId || this.together.has(photo.id)) continue
      const swap = this.buffer.findIndex((other, j) => j > i && other.burstId !== before.burstId)
      if (swap === -1) return
      const other = this.buffer[swap]
      if (!other || !photo) return
      this.buffer[i] = other
      this.buffer[swap] = photo
    }
  }

  private preloadAheadOfTime() {
    const upcoming = [this.state.current, ...this.buffer.slice(0, this.preloadAhead)]
    for (const photo of upcoming) {
      if (!photo || this.ready.has(photo.displayUrl) || this.preloading.has(photo.displayUrl)) continue
      const url = photo.displayUrl
      this.preloading.add(url)
      this.preload(url)
        .then(() => {
          this.ready.add(url)
          this.emit()
        })
        .catch(() => {
          // Image indisponible : elle se chargera normalement à l'affichage.
        })
        .finally(() => this.preloading.delete(url))
    }
  }

  private update(patch: Partial<QueueState>) {
    this.state = { ...this.state, ...patch }
    this.emit()
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }
}
