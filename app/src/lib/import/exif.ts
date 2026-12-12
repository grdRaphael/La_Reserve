/**
 * Lit la date, les dimensions, l'orientation et le GPS d'une photo, dans le navigateur
 * (ticket n°14). Même résultat que le script (importer/reserve_import/metadata.py) :
 * - un JPG range ses données EXIF dans un segment « APP1 », qui est un petit fichier TIFF ;
 * - un CR3 est un conteneur de « boîtes » (comme une vidéo MP4) : Canon y range ses données
 *   dans les boîtes CMT1 à CMT4, et l'image pleine taille en JPEG dans la première piste.
 * On ne lit que le début des fichiers : quelques dizaines de kilo-octets.
 */

export type Metadata = {
  /** Heure de prise de vue de l'appareil, ISO 8601 sans fuseau (« 2024-10-15T07:12:03.26 »). */
  takenAt: string | null
  /** Dimensions de l'original, dans le bon sens. */
  width: number | null
  height: number | null
  /** Orientation EXIF (1 = normale, 6 et 8 = tournée d'un quart de tour). */
  orientation: number
  latitude: number | null
  longitude: number | null
}

export const EMPTY_METADATA: Metadata = {
  takenAt: null,
  width: null,
  height: null,
  orientation: 1,
  latitude: null,
  longitude: null,
}

type Value = number | string | number[]
/** Les tags lus, par numéro (0x9003 = DateTimeOriginal…). */
type Tags = Map<number, Value>

const TAG = {
  imageWidth: 0x0100,
  imageLength: 0x0101,
  orientation: 0x0112,
  dateTime: 0x0132,
  exifIfd: 0x8769,
  gpsIfd: 0x8825,
  dateTimeOriginal: 0x9003,
  subSecTimeOriginal: 0x9291,
  exifImageWidth: 0xa002,
  exifImageLength: 0xa003,
} as const

const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }

/** Lit un répertoire TIFF (IFD) : ses tags, et l'adresse des répertoires EXIF et GPS. */
function readIfd(view: DataView, tiff: number, offset: number, little: boolean, into: Tags): void {
  if (tiff + offset + 2 > view.byteLength) return
  const count = view.getUint16(tiff + offset, little)
  for (let i = 0; i < count; i++) {
    const entry = tiff + offset + 2 + i * 12
    if (entry + 12 > view.byteLength) return
    const tag = view.getUint16(entry, little)
    const type = view.getUint16(entry + 2, little)
    const n = view.getUint32(entry + 4, little)
    const size = (TYPE_SIZES[type] ?? 0) * n
    if (!size) continue
    const at = size <= 4 ? entry + 8 : tiff + view.getUint32(entry + 8, little)
    if (at + size > view.byteLength) continue
    if (type === 2) {
      let text = ''
      for (let j = 0; j < n; j++) {
        const code = view.getUint8(at + j)
        if (code === 0) break
        text += String.fromCharCode(code)
      }
      into.set(tag, text.trim())
    } else if (type === 5 || type === 10) {
      const values: number[] = []
      for (let j = 0; j < n; j++) {
        const num = type === 5 ? view.getUint32(at + j * 8, little) : view.getInt32(at + j * 8, little)
        const den =
          type === 5 ? view.getUint32(at + j * 8 + 4, little) : view.getInt32(at + j * 8 + 4, little)
        values.push(den ? num / den : 0)
      }
      into.set(tag, values)
    } else if (type === 3) {
      into.set(tag, view.getUint16(at, little))
    } else if (type === 4 || type === 9) {
      into.set(tag, type === 4 ? view.getUint32(at, little) : view.getInt32(at, little))
    } else if (type === 1 || type === 7) {
      into.set(
        tag,
        n === 1
          ? view.getUint8(at)
          : String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, Math.min(n, 64))),
      )
    }
  }
}

/** Un petit fichier TIFF : le répertoire principal, puis les répertoires EXIF et GPS. */
export function readTiff(bytes: Uint8Array): { tags: Tags; gps: Tags } {
  const tags: Tags = new Map()
  const gps: Tags = new Map()
  if (bytes.length < 8) return { tags, gps }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const order = view.getUint16(0)
  const little = order === 0x4949
  if (!little && order !== 0x4d4d) return { tags, gps }
  readIfd(view, 0, view.getUint32(4, little), little, tags)
  const exif = tags.get(TAG.exifIfd)
  if (typeof exif === 'number') readIfd(view, 0, exif, little, tags)
  const gpsAt = tags.get(TAG.gpsIfd)
  if (typeof gpsAt === 'number') readIfd(view, 0, gpsAt, little, gps)
  return { tags, gps }
}

/** Le segment EXIF d'un JPG (APP1 « Exif »), ou rien. */
export function jpegExif(bytes: Uint8Array): Uint8Array | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let pos = 2
  while (pos + 4 <= bytes.length && bytes[pos] === 0xff) {
    const marker = bytes[pos + 1] ?? 0
    const length = ((bytes[pos + 2] ?? 0) << 8) | (bytes[pos + 3] ?? 0)
    if (marker === 0xda || marker === 0xd9) return null // début de l'image : plus de métadonnées
    if (
      marker === 0xe1 &&
      bytes[pos + 4] === 0x45 && // « Exif\0\0 »
      bytes[pos + 5] === 0x78 &&
      bytes[pos + 6] === 0x69 &&
      bytes[pos + 7] === 0x66
    ) {
      return bytes.subarray(pos + 10, pos + 2 + length)
    }
    pos += 2 + length
  }
  return null
}

type Box = { kind: string; start: number; end: number }

/** Les boîtes ISO BMFF entre `start` et `end` (comme _boxes dans metadata.py). */
function boxes(view: DataView, start: number, end: number): Box[] {
  const list: Box[] = []
  let pos = start
  while (pos + 8 <= end) {
    let size = view.getUint32(pos)
    const kind = String.fromCharCode(
      view.getUint8(pos + 4),
      view.getUint8(pos + 5),
      view.getUint8(pos + 6),
      view.getUint8(pos + 7),
    )
    let header = 8
    if (size === 1) {
      if (pos + 16 > end) break
      size = Number(view.getBigUint64(pos + 8))
      header = 16
    } else if (size === 0) {
      size = end - pos
    }
    if (size < header) break
    list.push({ kind, start: pos + header, end: Math.min(pos + size, end) })
    pos += size
  }
  return list
}

const CANON_UUID = '85c0b687820f11e08111f4ce462b6a48'

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export type Cr3Layout = {
  /** Blocs EXIF de Canon (CMT1 à CMT4), chacun étant un petit fichier TIFF. */
  blocks: Record<string, Uint8Array>
  /** Où se trouve l'image pleine taille (un JPEG) dans le fichier. */
  jpeg: { offset: number; size: number } | null
  /** Taille de l'en-tête à lire pour tout trouver (si `head` était trop court). */
  needed: number
}

/** Les informations d'un CR3, à partir de son début (`head`, qui doit contenir la boîte moov). */
export function readCr3(head: Uint8Array): Cr3Layout {
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength)
  const layout: Cr3Layout = { blocks: {}, jpeg: null, needed: 0 }
  for (const box of boxes(view, 0, head.byteLength)) {
    if (box.kind !== 'moov') continue
    // La boîte moov est coupée : il faut lire plus loin.
    const declared = view.getUint32(box.start - 8)
    if (declared > 1 && box.start - 8 + declared > head.byteLength) {
      layout.needed = box.start - 8 + declared
      return layout
    }
    let firstTrack = true
    for (const inner of boxes(view, box.start, box.end)) {
      if (inner.kind === 'uuid' && hex(head.subarray(inner.start, inner.start + 16)) === CANON_UUID) {
        for (const block of boxes(view, inner.start + 16, inner.end)) {
          if (block.kind.startsWith('CMT')) layout.blocks[block.kind] = head.subarray(block.start, block.end)
        }
      }
      if (inner.kind === 'trak' && firstTrack) {
        firstTrack = false
        layout.jpeg = firstTrackSample(view, inner)
      }
    }
  }
  return layout
}

/** La première image de la première piste : chez Canon, le JPEG pleine taille. */
function firstTrackSample(view: DataView, trak: Box): { offset: number; size: number } | null {
  const find = (parent: Box | undefined, kind: string) =>
    parent ? boxes(view, parent.start, parent.end).find((b) => b.kind === kind) : undefined
  const stbl = find(find(find(trak, 'mdia'), 'minf'), 'stbl')
  const stsz = find(stbl, 'stsz')
  const offsets = find(stbl, 'co64') ?? find(stbl, 'stco')
  if (!stsz || !offsets) return null
  let size = view.getUint32(stsz.start + 4)
  if (size === 0) size = view.getUint32(stsz.start + 12)
  const offset =
    offsets.kind === 'co64' ? Number(view.getBigUint64(offsets.start + 8)) : view.getUint32(offsets.start + 8)
  return size > 0 ? { offset, size } : null
}

function firstNumber(value: Value | undefined): number | null {
  if (typeof value === 'number') return value
  if (Array.isArray(value) && typeof value[0] === 'number') return value[0]
  return null
}

function gpsCoordinate(values: Value | undefined, ref: Value | undefined): number | null {
  if (!Array.isArray(values) || values.length !== 3) return null
  const [degrees = 0, minutes = 0, seconds = 0] = values
  let coordinate = degrees + minutes / 60 + seconds / 3600
  if (typeof ref === 'string' && ['S', 'W'].includes(ref.trim().toUpperCase())) coordinate = -coordinate
  return Math.round(coordinate * 1e6) / 1e6
}

function takenAt(tags: Tags): string | null {
  const raw = String(tags.get(TAG.dateTimeOriginal) ?? tags.get(TAG.dateTime) ?? '').trim()
  if (raw.length < 19 || raw.startsWith('0000')) return null
  const date = raw.slice(0, 10).replace(/:/g, '-')
  const time = raw.slice(11, 19)
  const subsec = String(tags.get(TAG.subSecTimeOriginal) ?? '').trim()
  return `${date}T${time}${/^\d+$/.test(subsec) ? `.${subsec}` : ''}`
}

/** Les métadonnées à partir des tags lus (même logique que read_metadata dans metadata.py). */
export function metadataFromTags(tags: Tags, gps: Tags): Metadata {
  const orientation = firstNumber(tags.get(TAG.orientation)) || 1
  let width = firstNumber(tags.get(TAG.exifImageWidth)) || firstNumber(tags.get(TAG.imageWidth))
  let height = firstNumber(tags.get(TAG.exifImageLength)) || firstNumber(tags.get(TAG.imageLength))
  if (width && height && orientation >= 5 && orientation <= 8) [width, height] = [height, width]
  const hasGps = gps.has(2) && gps.has(4)
  return {
    takenAt: takenAt(tags),
    width: width || null,
    height: height || null,
    orientation,
    latitude: hasGps ? gpsCoordinate(gps.get(2), gps.get(1) ?? 'N') : null,
    longitude: hasGps ? gpsCoordinate(gps.get(4), gps.get(3) ?? 'E') : null,
  }
}

/** Les métadonnées d'un JPG, à partir de son début (64 Ko suffisent). */
export function jpegMetadata(head: Uint8Array): Metadata {
  const exif = jpegExif(head)
  if (!exif) return { ...EMPTY_METADATA }
  const { tags, gps } = readTiff(exif)
  return metadataFromTags(tags, gps)
}

/** Les métadonnées d'un CR3 : CMT1 (image), CMT2 (prise de vue), CMT4 (GPS seul). */
export function cr3Metadata(layout: Cr3Layout): Metadata {
  const tags: Tags = new Map()
  for (const name of ['CMT1', 'CMT2']) {
    const block = layout.blocks[name]
    if (block) for (const [tag, value] of readTiff(block).tags) tags.set(tag, value)
  }
  // CMT4 est un répertoire GPS isolé : ses tags 1 à 4 sont la latitude et la longitude.
  const gpsBlock = layout.blocks.CMT4
  const gps = gpsBlock ? readTiff(gpsBlock).tags : new Map<number, Value>()
  return metadataFromTags(tags, gps)
}

/** Complète les métadonnées du RAW avec celles du JPG du boîtier (comme le script). */
export function mergeMetadata(raw: Metadata, jpg: Metadata): Metadata {
  const hasSize = raw.width && raw.height
  return {
    ...raw,
    takenAt: raw.takenAt ?? jpg.takenAt,
    width: hasSize ? raw.width : jpg.width,
    height: hasSize ? raw.height : jpg.height,
    latitude: raw.latitude ?? jpg.latitude,
    longitude: raw.longitude ?? jpg.longitude,
  }
}

async function readHead(file: Blob, size: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, size).arrayBuffer())
}

/** Lit un CR3 : ses métadonnées et l'emplacement de son image pleine taille. */
export async function readCr3File(file: Blob): Promise<{ metadata: Metadata; jpeg: Cr3Layout['jpeg'] }> {
  let layout = readCr3(await readHead(file, 256 * 1024))
  if (layout.needed) layout = readCr3(await readHead(file, layout.needed))
  return { metadata: cr3Metadata(layout), jpeg: layout.jpeg }
}

export async function readJpegFile(file: Blob): Promise<Metadata> {
  return jpegMetadata(await readHead(file, 128 * 1024))
}
