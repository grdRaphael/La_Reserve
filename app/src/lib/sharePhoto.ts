/**
 * Partager une photo triée depuis le téléphone (demande du 15/12) : la feuille de partage de
 * l'iPhone l'envoie vers Instagram, Photos ou une app de retouche. On part de la copie en ligne
 * (2 560 px) : Instagram réduit de toute façon à 1 080 px de large. Elle est convertie en JPEG,
 * que toutes les apps acceptent, et ne contient donc ni le lieu ni les réglages de l'appareil.
 */
import type { PhotoCard } from '../../shared/api'
import { download } from './backupClient'
import { deliver, type ShareResult } from './shareDelivery'

type Shareable = Pick<PhotoCard, 'id' | 'displayUrl'>

const JPEG_QUALITY = 0.92

async function toJpeg(photo: Shareable): Promise<File> {
  const response = await fetch(photo.displayUrl)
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
