/**
 * L'import depuis l'app sur l'ordinateur (ticket n°14), dossier par dossier, comme le script :
 * chaque photo est lue sur le disque, réduite dans le navigateur, puis ses deux images partent
 * en ligne ; une fois le dossier fini, les rafales sont repérées et les fiches enregistrées.
 * Une fiche n'est enregistrée qu'une fois ses images en ligne : l'app ne montre jamais une
 * photo sans image. Si l'import s'arrête, il suffit de le relancer : il reprend où il en était.
 * Les originaux ne sont jamais modifiés, ni envoyés.
 */
import type { ImportKnownResponse, ImportPhoto, ImportPhotosResponse } from '../../../shared/api'
import { EMPTY_METADATA, type Metadata, mergeMetadata, readCr3File, readJpegFile } from './exif'
import type { PrepareRequest, PrepareResult } from './prepare.worker'
import { mainFile, parentDir, photoId, type SourcePhoto, sourceFormat, splitExtension } from './scan'

export type ImportItem = { photo: SourcePhoto; id: string }

export type ImportError = { path: string; message: string }

export type ImportProgress = {
  total: number
  /** Photos traitées (envoyées ou en erreur). */
  done: number
  sent: number
  created: number
  updated: number
  errors: ImportError[]
  /** La photo en cours, pour l'afficher. */
  current: string | null
}

/** L'import s'arrête net : session expirée, connexion perdue. */
export class ImportStopped extends Error {}

const RETRIES = 4
/** Au-delà, la connexion est sans doute coupée : on arrête plutôt que d'échouer photo par photo. */
const MAX_FAILURES_IN_A_ROW = 5

async function request(
  method: string,
  path: string,
  body?: BodyInit,
  contentType?: string,
): Promise<Response> {
  let last = ''
  for (let attempt = 0; attempt < RETRIES; attempt++) {
    try {
      const response = await fetch(path, {
        method,
        body,
        credentials: 'same-origin',
        headers: contentType ? { 'Content-Type': contentType } : undefined,
      })
      if (response.status === 401) {
        throw new ImportStopped(
          'Ta session a expiré. Reconnecte-toi, puis relance l’import : il reprendra où il en était.',
        )
      }
      if (response.status === 507) {
        throw new ImportStopped(
          'La place réservée aux photos est pleine : l’import s’arrête pour rester gratuit.',
        )
      }
      if (response.ok) return response
      if (response.status < 500 && response.status !== 429) {
        throw new Error(`le serveur a refusé (${response.status})`)
      }
      last = `le serveur ne répond pas (${response.status})`
    } catch (err) {
      if (err instanceof ImportStopped) throw err
      if (err instanceof Error && err.message.startsWith('le serveur a refusé')) throw err
      last = 'pas de connexion'
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt))
  }
  throw new Error(last)
}

/** Les photos déjà en ligne : on ne renvoie que les nouvelles. */
export async function planImport(photos: SourcePhoto[]): Promise<{ todo: ImportItem[]; online: number }> {
  const response = await request('GET', '/api/import/photos')
  const known = new Set(((await response.json()) as ImportKnownResponse).photos.map((p) => p.id))
  const items = await Promise.all(
    photos.map(async (photo) => ({ photo, id: await photoId(photo.sourcePath) })),
  )
  const todo = items.filter((item) => !known.has(item.id))
  return { todo, online: items.length - todo.length }
}

/**
 * Recalcule les rafales et séries de toute la réserve sur le serveur, sans rien réimporter :
 * les photos déjà en ligne profitent aussi de la règle actuelle.
 */
export async function regroupOnline(): Promise<void> {
  await request('POST', '/api/import/regroup')
}

/** Quelques fils qui préparent les images en parallèle. */
class WorkerPool {
  private readonly idle: Worker[] = []
  private readonly waiting: ((worker: Worker) => void)[] = []
  private readonly all: Worker[] = []
  private next = 0

  constructor(size: number) {
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('./prepare.worker.ts', import.meta.url), { type: 'module' })
      this.all.push(worker)
      this.idle.push(worker)
    }
  }

  private take(): Promise<Worker> {
    const worker = this.idle.pop()
    return worker ? Promise.resolve(worker) : new Promise((resolve) => this.waiting.push(resolve))
  }

  private give(worker: Worker) {
    const waiter = this.waiting.shift()
    if (waiter) waiter(worker)
    else this.idle.push(worker)
  }

  async prepare(image: Blob, orientation: number): Promise<PrepareResult> {
    const worker = await this.take()
    const id = this.next++
    try {
      return await new Promise<PrepareResult>((resolve) => {
        worker.onmessage = (event: MessageEvent<PrepareResult>) => resolve(event.data)
        worker.onerror = (event) => resolve({ id, ok: false, error: event.message || 'image illisible' })
        const message: PrepareRequest = { id, image, orientation }
        worker.postMessage(message)
      })
    } finally {
      this.give(worker)
    }
  }

  close() {
    for (const worker of this.all) worker.terminate()
  }
}

/** Les métadonnées d'une photo et l'image à décoder (le JPG, sinon l'image cachée dans le CR3). */
async function readPhoto(
  photo: SourcePhoto,
): Promise<{ metadata: Metadata; image: Blob; orientation: number }> {
  let rawMeta: Metadata = { ...EMPTY_METADATA }
  let cr3Image: Blob | null = null
  if (photo.raw && splitExtension(photo.raw.name)[1] === '.cr3') {
    const cr3 = await readCr3File(photo.raw)
    rawMeta = cr3.metadata
    if (cr3.jpeg) cr3Image = photo.raw.slice(cr3.jpeg.offset, cr3.jpeg.offset + cr3.jpeg.size, 'image/jpeg')
  }
  if (photo.jpg) {
    const jpgMeta = await readJpegFile(photo.jpg)
    return {
      metadata: photo.raw ? mergeMetadata(rawMeta, jpgMeta) : jpgMeta,
      image: photo.jpg,
      orientation: 1,
    }
  }
  if (!cr3Image)
    throw new Error('ce format RAW ne se lit pas dans le navigateur : utilise le script d’import')
  return { metadata: rawMeta, image: cr3Image, orientation: rawMeta.orientation }
}

async function upload(key: string, blob: Blob): Promise<void> {
  const path = `/api/import/files/${key.split('/').map(encodeURIComponent).join('/')}`
  await request('PUT', path, blob, blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg')
}

async function prepareAndSend(item: ImportItem, pool: WorkerPool): Promise<ImportPhoto> {
  const { photo, id } = item
  const { metadata, image, orientation } = await readPhoto(photo)
  const result = await pool.prepare(image, orientation)
  if (!result.ok) throw new Error(result.error)

  const thumbKey = `thumb/${id}.${result.extension}`
  const displayKey = `display/${id}.${result.extension}`
  await upload(thumbKey, result.thumb)
  await upload(displayKey, result.display)

  const hasSize = metadata.width && metadata.height
  return {
    id,
    sourcePath: photo.sourcePath,
    sourceFormat: sourceFormat(photo),
    sourceSize: mainFile(photo).size || null,
    folder: photo.folder,
    takenAt: metadata.takenAt,
    width: hasSize ? (metadata.width ?? result.width) : result.width,
    height: hasSize ? (metadata.height ?? result.height) : result.height,
    latitude: metadata.latitude,
    longitude: metadata.longitude,
    thumbKey,
    displayKey,
    hdKey: null,
    sharpnessScore: result.sharpness,
    visualHash: result.visualHash,
    burstId: null,
  }
}

/** Groupe les photos par dossier, dans l'ordre (elles arrivent triées par chemin). */
function byFolder(items: ImportItem[]): ImportItem[][] {
  const groups: ImportItem[][] = []
  let current = ''
  for (const item of items) {
    const dir = parentDir(item.photo.sourcePath)
    const last = groups[groups.length - 1]
    if (last && dir === current) last.push(item)
    else groups.push([item])
    current = dir
  }
  return groups
}

export function defaultWorkerCount(): number {
  return Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)))
}

export async function runImport(
  todo: ImportItem[],
  {
    signal,
    onProgress,
    workers = defaultWorkerCount(),
  }: { signal?: AbortSignal; onProgress?: (progress: ImportProgress) => void; workers?: number } = {},
): Promise<ImportProgress> {
  const progress: ImportProgress = {
    total: todo.length,
    done: 0,
    sent: 0,
    created: 0,
    updated: 0,
    errors: [],
    current: null,
  }
  const report = () => onProgress?.({ ...progress, errors: [...progress.errors] })
  const pool = new WorkerPool(workers)
  let failuresInARow = 0
  // Un fil s'est arrêté net : les autres s'arrêtent aussi.
  let stopped = false

  try {
    await request('POST', '/api/import/catalog')
    for (const group of byFolder(todo)) {
      if (signal?.aborted) break
      const records: ImportPhoto[] = []
      let index = 0
      // Une photo de plus que de fils : pendant qu'une image part en ligne, la suivante se prépare.
      const lanes = Array.from({ length: workers + 1 }, async () => {
        for (;;) {
          if (signal?.aborted || stopped) return
          const item = group[index++]
          if (!item) return
          progress.current = item.photo.sourcePath
          report()
          try {
            records.push(await prepareAndSend(item, pool))
            progress.sent++
            failuresInARow = 0
          } catch (err) {
            if (err instanceof ImportStopped) {
              stopped = true
              throw err
            }
            progress.errors.push({
              path: item.photo.sourcePath,
              message: err instanceof Error ? err.message : String(err),
            })
            if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
              stopped = true
              throw new ImportStopped('La connexion semble coupée. Vérifie-la, puis relance l’import.')
            }
          }
          progress.done++
          report()
        }
      })
      await Promise.all(lanes)
      if (records.length === 0) continue

      // Les rafales et séries sont calculées par le serveur, avec les photos déjà en ligne.
      records.sort((a, b) => (a.sourcePath < b.sourcePath ? -1 : 1))
      for (let start = 0; start < records.length; start += 100) {
        const response = await request(
          'POST',
          '/api/import/photos',
          JSON.stringify({ photos: records.slice(start, start + 100) }),
          'application/json',
        )
        const result = (await response.json()) as ImportPhotosResponse
        progress.created += result.created
        progress.updated += result.updated
      }
      report()
    }
  } finally {
    pool.close()
    progress.current = null
    report()
  }
  return progress
}
