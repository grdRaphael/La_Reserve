import { recordApi } from './metrics'

export interface Photo {
  key: string
  url: string
}

const PRELOAD_AHEAD = 3
const REFILL_BELOW = 6

/**
 * File des photos à trier : récupère des lots depuis l'API, évite les doublons
 * et précharge (télécharge + décode) les 3 photos suivantes.
 */
export class PhotoQueue {
  private queue: Photo[] = []
  private seen = new Set<string>()
  private decoded = new Set<string>()
  private preloading = new Map<string, HTMLImageElement>()
  private fetching: Promise<void> | null = null
  total = 0

  async init() {
    await this.refill()
    this.preload()
  }

  get remaining() {
    return Math.max(0, this.total - this.seen.size)
  }

  isDecoded(key: string) {
    return this.decoded.has(key)
  }

  /** La photo qui viendra après (sans la retirer de la file). */
  peek(): Photo | null {
    return this.queue[0] ?? null
  }

  /** Photo suivante (ou null s'il n'y en a plus). */
  async next(): Promise<Photo | null> {
    if (this.queue.length === 0) await this.refill()
    const photo = this.queue.shift() ?? null
    if (photo) this.seen.add(photo.key)
    if (this.queue.length < REFILL_BELOW) void this.refill().then(() => this.preload())
    this.preload()
    return photo
  }

  private refill(): Promise<void> {
    if (this.fetching) return this.fetching
    this.fetching = (async () => {
      const t0 = performance.now()
      const res = await fetch('/api/photos?count=20', { cache: 'no-store' })
      recordApi(performance.now() - t0)
      if (!res.ok) throw new Error(`API ${res.status}`)
      const data = (await res.json()) as { total: number; photos: Photo[] }
      this.total = data.total
      const queued = new Set(this.queue.map((p) => p.key))
      for (const p of data.photos) {
        if (!this.seen.has(p.key) && !queued.has(p.key)) this.queue.push(p)
      }
    })().finally(() => {
      this.fetching = null
    })
    return this.fetching
  }

  private preload() {
    for (const photo of this.queue.slice(0, PRELOAD_AHEAD)) {
      if (this.preloading.has(photo.key) || this.decoded.has(photo.key)) continue
      const img = new Image()
      img.decoding = 'async'
      img.src = photo.url
      this.preloading.set(photo.key, img)
      img
        .decode()
        .then(() => this.decoded.add(photo.key))
        .catch(() => {})
        .finally(() => this.preloading.delete(photo.key))
    }
  }
}
