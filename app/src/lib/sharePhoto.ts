/**
 * Partager une photo triée depuis le téléphone (demande du 15/12) : la feuille de partage de
 * l'iPhone l'envoie vers Instagram, Photos ou une app de retouche. On part de la copie en ligne
 * (2 560 px) : Instagram réduit de toute façon à 1 080 px de large. Elle est convertie en JPEG,
 * que toutes les apps acceptent, et ne contient donc ni le lieu ni les réglages de l'appareil.
 */
import type { PhotoCard } from '../../shared/api'
import { download } from './backupClient'
import type { JpegRequest, JpegResult } from './jpeg.worker'
import { deliver, type ShareResult } from './shareDelivery'

type Shareable = Pick<PhotoCard, 'id' | 'displayUrl'>

const JPEG_QUALITY = 0.92

let worker: Worker | null = null
let requests = 0

/** La conversion dans un fil à part ; rien si le téléphone ne sait pas faire. */
function convertAside(url: string): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') return Promise.resolve(null)
  worker ??= new Worker(new URL('./jpeg.worker.ts', import.meta.url), { type: 'module' })
  const aside = worker
  requests += 1
  const id = requests
  return new Promise((resolve) => {
    const finish = (blob: Blob | null) => {
      aside.removeEventListener('message', onMessage)
      aside.removeEventListener('error', onError)
      resolve(blob)
    }
    const onMessage = (event: MessageEvent<JpegResult>) => {
      if (event.data.id === id) finish(event.data.blob)
    }
    const onError = () => {
      worker = null
      finish(null)
    }
    aside.addEventListener('message', onMessage)
    aside.addEventListener('error', onError)
    aside.postMessage({ id, url, quality: JPEG_QUALITY } satisfies JpegRequest)
  })
}

async function convertHere(url: string): Promise<Blob> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Photo indisponible (${response.status})`)
  const image = await createImageBitmap(await response.blob())
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Conversion impossible')
  context.drawImage(image, 0, 0)
  image.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob) throw new Error('Conversion impossible')
  return blob
}

async function toJpeg(photo: Shareable): Promise<File> {
  const url = new URL(photo.displayUrl, location.href).href
  const blob = (await convertAside(url)) ?? (await convertHere(url))
  return new File([blob], `la-reserve-${photo.id.slice(0, 8)}.jpg`, { type: 'image/jpeg' })
}

/** Une seule photo prête à la fois : celle qu'on regarde. */
let ready: { id: string; file: Promise<File> } | null = null

/** Prépare la photo regardée, pour que le partage s'ouvre dès le tap. */
export function preparePhoto(photo: Shareable): Promise<File> {
  if (ready?.id === photo.id) return ready.file
  const file = toJpeg(photo)
  const entry = { id: photo.id, file }
  ready = entry
  // Un échec (réseau) n'est pas gardé : le prochain essai recommence.
  file.catch(() => {
    if (ready === entry) ready = null
  })
  return file
}

export async function sharePhoto(photo: Shareable): Promise<ShareResult> {
  return deliver(await preparePhoto(photo), navigator, download)
}
