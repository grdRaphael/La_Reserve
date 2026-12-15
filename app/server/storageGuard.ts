import type { Env } from './env'

/**
 * Garde-fou des coûts. R2 (l'espace photos) est le seul service utilisé ici qui facture au-delà
 * de son offre gratuite (10 Go, 1 million d'écritures et 10 millions de lectures par mois) : les
 * autres s'arrêtent à leur limite. Deux protections, donc :
 * - la démonstration publique ne peut que lire (`readOnlyBucket`) ;
 * - l'import refuse une image qui ferait dépasser la place autorisée (`storageMeter`).
 */

/** Un visiteur de la démonstration a tenté d'écrire dans l'espace photos. */
export class DemoReadOnlyError extends Error {
  override name = 'DemoReadOnlyError'
}

/** L'espace photos en lecture seule. Lister compte comme une écriture chez Cloudflare : refusé aussi. */
export function readOnlyBucket(bucket: R2Bucket): R2Bucket {
  const refuse = () => Promise.reject(new DemoReadOnlyError('La démonstration est en lecture seule'))
  return {
    head: (key: string) => bucket.head(key),
    get: (key: string, options?: R2GetOptions) => bucket.get(key, options),
    put: refuse,
    delete: refuse,
    list: refuse,
    createMultipartUpload: refuse,
    resumeMultipartUpload: () => {
      throw new DemoReadOnlyError('La démonstration est en lecture seule')
    },
  } as unknown as R2Bucket
}

const GB = 1_000_000_000
/** Place autorisée si MAX_STORAGE_GB n'est pas réglé : sous les 10 Go gratuits du compte entier. */
const DEFAULT_MAX_GB = 7

export function maxStorageBytes(env: Pick<Env, 'MAX_STORAGE_GB'>): number {
  const asked = Number(env.MAX_STORAGE_GB)
  return (asked > 0 ? asked : DEFAULT_MAX_GB) * GB
}

/** On recompte tout au bout de ce temps : d'autres instances du serveur ont pu ajouter des images. */
const RECOUNT_MS = 10 * 60_000
/** Un comptage interrompu (requête annulée) ne bloque pas les suivants plus longtemps. */
const BUSY_MS = 30_000

/**
 * La place occupée dans l'espace photos. Compter d'un coup des milliers de fichiers dépasserait
 * les 10 ms de calcul de l'offre gratuite : chaque image envoyée fait avancer le comptage d'une
 * page (1 000 fichiers au plus). Le total est donc complet après quelques images.
 */
export class StorageMeter {
  private known = 0
  private countedAt = Number.NEGATIVE_INFINITY
  private scan: { bytes: number; cursor?: string } | null = null
  private busySince = Number.NEGATIVE_INFINITY

  /** Cette image tient-elle encore dans la place autorisée ? */
  async fits(bucket: R2Bucket, size: number, limit: number, now = Date.now()): Promise<boolean> {
    await this.advance(bucket, now)
    return Math.max(this.known, this.scan?.bytes ?? 0) + size <= limit
  }

  /** Une image vient d'être rangée. Une image remplacée compte deux fois jusqu'au prochain comptage. */
  add(size: number) {
    this.known += size
    if (this.scan) this.scan.bytes += size
  }

  private async advance(bucket: R2Bucket, now: number) {
    if (now - this.busySince < BUSY_MS) return
    if (!this.scan && now - this.countedAt < RECOUNT_MS) return
    this.busySince = now
    this.scan ??= { bytes: 0 }
    const scan = this.scan
    try {
      const page = await bucket.list({ cursor: scan.cursor, limit: 1000 })
      for (const object of page.objects) scan.bytes += object.size
      if (page.truncated) {
        scan.cursor = page.cursor
      } else {
        this.known = scan.bytes
        this.countedAt = now
        this.scan = null
      }
    } finally {
      this.busySince = Number.NEGATIVE_INFINITY
    }
  }
}

/** Le compteur de cette instance du serveur (un Worker n'a qu'un espace photos). */
export let storageMeter = new StorageMeter()

/** Pour les tests : repart d'un compteur neuf. */
export function resetStorageMeter() {
  storageMeter = new StorageMeter()
}
