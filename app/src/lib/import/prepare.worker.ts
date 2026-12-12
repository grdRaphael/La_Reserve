/// <reference lib="webworker" />
/**
 * Prépare une photo dans un fil à part, pour que l'app reste fluide (ticket n°14) :
 * l'image de travail de 3 000 px, la version d'affichage (2 560 px) et la miniature (400 px),
 * la netteté et l'empreinte visuelle. Comme le script (images.py). L'original n'est que lu.
 */
import { fitInside, sharpnessScore, toGray, visualHash } from './measure'

export const WORKING_SIDE = 3000
export const DISPLAY_SIDE = 2560
export const THUMB_SIDE = 400

export type PrepareRequest = {
  id: number
  /** Le JPEG à décoder : le JPG du boîtier, ou l'image cachée dans le CR3. */
  image: Blob
  /** Orientation à appliquer à la main (l'image cachée dans le CR3 n'en a pas). 1 sinon. */
  orientation: number
}

export type PrepareResult =
  | {
      id: number
      ok: true
      display: Blob
      thumb: Blob
      /** « webp », ou « jpg » si le navigateur ne sait pas créer de WebP. */
      extension: 'webp' | 'jpg'
      sharpness: number
      visualHash: string
      /** Taille de l'image décodée, dans le bon sens. */
      width: number
      height: number
    }
  | { id: number; ok: false; error: string }

type Canvas = OffscreenCanvas

function canvas(width: number, height: number): [Canvas, OffscreenCanvasRenderingContext2D] {
  const surface = new OffscreenCanvas(width, height)
  const context = surface.getContext('2d', { willReadFrequently: false })
  if (!context) throw new Error('dessin impossible dans ce navigateur')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  return [surface, context]
}

/** Réduit une image par moitiés successives : plus net qu'une seule grande réduction. */
function shrink(source: Canvas | ImageBitmap, width: number, height: number): Canvas {
  let current: Canvas | ImageBitmap = source
  let w = source.width
  let h = source.height
  while (w / 2 >= width && h / 2 >= height && w > width * 1.5) {
    w = Math.round(w / 2)
    h = Math.round(h / 2)
    const [step, context] = canvas(w, h)
    context.drawImage(current, 0, 0, w, h)
    current = step
  }
  const [result, context] = canvas(width, height)
  context.drawImage(current, 0, 0, width, height)
  return result
}

/** Applique une orientation EXIF (3 : demi-tour, 6 : quart de tour à droite, 8 : à gauche). */
function orient(source: Canvas, orientation: number): Canvas {
  if (![3, 6, 8].includes(orientation)) return source
  const turn = orientation !== 3
  const [result, context] = canvas(turn ? source.height : source.width, turn ? source.width : source.height)
  if (orientation === 3) {
    context.translate(source.width, source.height)
    context.rotate(Math.PI)
  } else if (orientation === 6) {
    context.translate(source.height, 0)
    context.rotate(Math.PI / 2)
  } else {
    context.translate(0, source.width)
    context.rotate(-Math.PI / 2)
  }
  context.drawImage(source, 0, 0)
  return result
}

let webpWorks: boolean | null = null

async function encode(surface: Canvas, quality: number): Promise<{ blob: Blob; extension: 'webp' | 'jpg' }> {
  if (webpWorks !== false) {
    const blob = await surface.convertToBlob({ type: 'image/webp', quality })
    webpWorks = blob.type === 'image/webp'
    if (webpWorks) return { blob, extension: 'webp' }
  }
  // Safari ne sait pas créer de WebP : un JPEG un peu plus soigné, que le serveur accepte aussi.
  return {
    blob: await surface.convertToBlob({ type: 'image/jpeg', quality: quality + 0.05 }),
    extension: 'jpg',
  }
}

async function prepare({ id, image, orientation }: PrepareRequest): Promise<PrepareResult> {
  const bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' })
  // Taille de l'original, dans le bon sens (si les métadonnées ne la donnent pas).
  const turned = orientation === 6 || orientation === 8
  const width = turned ? bitmap.height : bitmap.width
  const height = turned ? bitmap.width : bitmap.height
  let working: Canvas
  try {
    const [w, h] = fitInside(bitmap.width, bitmap.height, WORKING_SIDE)
    working = orient(shrink(bitmap, w, h), orientation)
  } finally {
    bitmap.close()
  }

  const context = working.getContext('2d')
  if (!context) throw new Error('lecture de l’image impossible')
  const pixels = context.getImageData(0, 0, working.width, working.height).data
  const gray = toGray(pixels, working.width, working.height)

  const [dw, dh] = fitInside(working.width, working.height, DISPLAY_SIDE)
  const [tw, th] = fitInside(working.width, working.height, THUMB_SIDE)
  const display = await encode(dw === working.width ? working : shrink(working, dw, dh), 0.82)
  const thumb = await encode(shrink(working, tw, th), 0.75)
  return {
    id,
    ok: true,
    display: display.blob,
    thumb: thumb.blob,
    extension: display.extension,
    sharpness: sharpnessScore(gray, working.width, working.height),
    visualHash: visualHash(gray, working.width, working.height),
    width,
    height,
  }
}

self.onmessage = async (event: MessageEvent<PrepareRequest>) => {
  let result: PrepareResult
  try {
    result = await prepare(event.data)
  } catch (err) {
    result = { id: event.data.id, ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  ;(self as unknown as Worker).postMessage(result)
}
