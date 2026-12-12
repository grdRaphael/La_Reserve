import { describe, expect, it } from 'vitest'
import { assignBursts } from '../src/lib/import/bursts'
import { cr3Metadata, jpegMetadata, mergeMetadata, readCr3 } from '../src/lib/import/exif'
import { fitInside, hashDistance, sharpnessScore, visualHash } from '../src/lib/import/measure'
import { entriesFromInput, groupPhotos, photoId, sourceFormat } from '../src/lib/import/scan'

const file = (name: string, size = 1) => new File([new Uint8Array(size)], name)

describe('import depuis l’app : les photos du dossier (ticket n°14)', () => {
  it('regroupe le RAW et le JPG d’une même photo, comme le script', () => {
    const photos = groupPhotos(
      [
        { path: '2024/Lions/IMG_2.JPG', file: file('IMG_2.JPG') },
        { path: '2024/Lions/IMG_2.CR3', file: file('IMG_2.CR3') },
        { path: '2024/Lions/IMG_1.cr3', file: file('IMG_1.cr3') },
        { path: 'IMG_9.jpeg', file: file('IMG_9.jpeg') },
        { path: '2024/Lions/notes.txt', file: file('notes.txt') },
        { path: '2024/Lions/._IMG_3.JPG', file: file('._IMG_3.JPG') },
        { path: '$RECYCLE.BIN/IMG_4.JPG', file: file('IMG_4.JPG') },
        { path: '.cache/IMG_5.JPG', file: file('IMG_5.JPG') },
        { path: 'IMG_9.CR3', file: file('IMG_9.CR3', 0) },
      ],
      'Afrique',
    )
    expect(photos.map((p) => [p.sourcePath, p.folder, sourceFormat(p)])).toEqual([
      ['2024/Lions/IMG_1', 'Lions', 'CR3'],
      ['2024/Lions/IMG_2', 'Lions', 'CR3+JPG'],
      ['IMG_9', 'Afrique', 'JPG'],
    ])
  })

  it('calcule le même identifiant que le script (SHA-1 du chemin)', async () => {
    // Valeur donnée par importer/reserve_import/scan.py pour cette photo de l'échantillon.
    expect(await photoId('IMG_1542')).toBe('b314ced491e6267155c9')
  })

  it('retire le nom du dossier choisi des chemins donnés par <input webkitdirectory>', () => {
    const photo = file('IMG_1.JPG')
    Object.defineProperty(photo, 'webkitRelativePath', { value: 'Afrique/2024/IMG_1.JPG' })
    expect(entriesFromInput([photo])).toEqual({
      rootName: 'Afrique',
      entries: [{ path: '2024/IMG_1.JPG', file: photo }],
    })
  })
})

// ── Petits fichiers TIFF, JPEG et CR3 fabriqués pour les tests ──────────────

type Entry = { tag: number; type: number; values: number[] | string }

/** Un fichier TIFF (petit-boutiste) : un répertoire principal, et des sous-répertoires. */
function tiff(main: Entry[], exif: Entry[] = [], gps: Entry[] = []): Uint8Array {
  const bytes: number[] = [0x49, 0x49, 42, 0, 8, 0, 0, 0]
  const u16 = (at: number, v: number) => {
    bytes[at] = v & 0xff
    bytes[at + 1] = (v >> 8) & 0xff
  }
  const u32 = (at: number, v: number) => {
    for (let i = 0; i < 4; i++) bytes[at + i] = (v >>> (8 * i)) & 0xff
  }
  const writeIfd = (entries: Entry[]): number => {
    const start = bytes.length
    const sorted = [...entries].sort((a, b) => a.tag - b.tag)
    bytes.length = start + 2 + sorted.length * 12 + 4
    bytes.fill(0, start)
    u16(start, sorted.length)
    sorted.forEach((entry, i) => {
      const at = start + 2 + i * 12
      u16(at, entry.tag)
      u16(at + 2, entry.type)
      const data: number[] = []
      if (typeof entry.values === 'string') for (const ch of `${entry.values}\0`) data.push(ch.charCodeAt(0))
      else
        for (const v of entry.values) {
          if (entry.type === 3) data.push(v & 0xff, (v >> 8) & 0xff)
          else if (entry.type === 4) data.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24)
          else if (entry.type === 5) {
            const den = 1000
            const num = Math.round(v * den)
            data.push(
              num & 0xff,
              (num >> 8) & 0xff,
              (num >> 16) & 0xff,
              num >>> 24,
              den & 0xff,
              den >> 8,
              0,
              0,
            )
          }
        }
      u32(at + 4, typeof entry.values === 'string' ? data.length : entry.values.length)
      if (data.length <= 4) {
        for (const [j, b] of data.entries()) bytes[at + 8 + j] = b
      } else {
        u32(at + 8, bytes.length)
        bytes.push(...data)
      }
    })
    return start
  }
  const exifAt = exif.length ? 1 : 0
  const gpsAt = gps.length ? 1 : 0
  const ifd0 = writeIfd([
    ...main,
    ...(exifAt ? [{ tag: 0x8769, type: 4, values: [0] }] : []),
    ...(gpsAt ? [{ tag: 0x8825, type: 4, values: [0] }] : []),
  ])
  const patch = (tag: number, offset: number) => {
    const count = bytes[ifd0] ?? 0
    for (let i = 0; i < count; i++) {
      const at = ifd0 + 2 + i * 12
      if ((bytes[at] ?? 0) + ((bytes[at + 1] ?? 0) << 8) === tag) u32(at + 8, offset)
    }
  }
  if (exifAt) patch(0x8769, writeIfd(exif))
  if (gpsAt) patch(0x8825, writeIfd(gps))
  return Uint8Array.from(bytes)
}

function jpegWith(exif: Uint8Array): Uint8Array {
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...exif]
  const length = payload.length + 2
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    4,
    0,
    0,
    0xff,
    0xe1,
    length >> 8,
    length & 0xff,
    ...payload,
    0xff,
    0xda,
  ])
}

function box(kind: string, ...children: Uint8Array[]): Uint8Array {
  const body = children.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(8 + body)
  new DataView(out.buffer).setUint32(0, 8 + body)
  out.set(
    [...kind].map((ch) => ch.charCodeAt(0)),
    4,
  )
  let at = 8
  for (const child of children) {
    out.set(child, at)
    at += child.length
  }
  return out
}

const bytesOf = (...values: number[]) => Uint8Array.from(values)

describe('import depuis l’app : les métadonnées (comme metadata.py)', () => {
  const main = [
    { tag: 0x0112, type: 3, values: [6] },
    { tag: 0x0132, type: 2, values: '2024:10:15 07:12:00' },
  ]
  const exif = [
    { tag: 0x9003, type: 2, values: '2024:10:15 07:12:03' },
    { tag: 0x9291, type: 2, values: '26' },
    { tag: 0xa002, type: 4, values: [6000] },
    { tag: 0xa003, type: 4, values: [4000] },
  ]
  const gps = [
    { tag: 1, type: 2, values: 'S' },
    { tag: 2, type: 5, values: [24, 30, 36] },
    { tag: 3, type: 2, values: 'E' },
    { tag: 4, type: 5, values: [31, 15, 0] },
  ]

  it('lit la date, la taille dans le bon sens et le GPS d’un JPG', () => {
    expect(jpegMetadata(jpegWith(tiff(main, exif, gps)))).toEqual({
      takenAt: '2024-10-15T07:12:03.26',
      width: 4000,
      height: 6000,
      orientation: 6,
      latitude: -24.51,
      longitude: 31.25,
    })
  })

  it('ne trouve rien dans un JPG sans EXIF, sans planter', () => {
    expect(jpegMetadata(bytesOf(0xff, 0xd8, 0xff, 0xda)).takenAt).toBeNull()
    expect(jpegMetadata(bytesOf(1, 2, 3)).width).toBeNull()
  })

  it('lit un CR3 : blocs CMT de Canon et emplacement de l’image pleine taille', () => {
    const canon = Uint8Array.from(
      '85c0b687820f11e08111f4ce462b6a48'.match(/../g)?.map((h) => Number.parseInt(h, 16)) ?? [],
    )
    const stsz = bytesOf(0, 0, 0, 0, 0, 0x0a, 0, 0, 0, 0, 0, 1)
    const co64 = bytesOf(0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0x12, 0x34)
    const file = Uint8Array.from([
      ...box('ftyp', bytesOf(0x63, 0x72, 0x78, 0x20)),
      ...box(
        'moov',
        box(
          'uuid',
          canon,
          box('CMT1', tiff([main[0] as Entry])),
          box('CMT2', tiff(exif)),
          box('CMT4', tiff(gps)),
        ),
        box('trak', box('mdia', box('minf', box('stbl', box('stsz', stsz), box('co64', co64))))),
      ),
    ])
    const layout = readCr3(file)
    expect(layout.jpeg).toEqual({ offset: 0x1234, size: 0x0a0000 })
    expect(cr3Metadata(layout)).toMatchObject({
      takenAt: '2024-10-15T07:12:03.26',
      width: 4000,
      height: 6000,
      latitude: -24.51,
    })
    // Début trop court : il indique combien lire.
    expect(readCr3(file.subarray(0, 40)).needed).toBe(file.length)
  })

  it('complète le RAW avec le JPG du boîtier', () => {
    const empty = {
      takenAt: null,
      width: null,
      height: null,
      orientation: 1,
      latitude: null,
      longitude: null,
    }
    const jpg = { ...empty, takenAt: '2024-01-01T10:00:00', width: 10, height: 20, latitude: 1, longitude: 2 }
    expect(mergeMetadata({ ...empty, width: 6000, height: 4000 }, jpg)).toMatchObject({
      takenAt: '2024-01-01T10:00:00',
      width: 6000,
      height: 4000,
      latitude: 1,
    })
  })
})

describe('import depuis l’app : netteté, empreinte et rafales', () => {
  const flat = (w: number, h: number, value = 128) => new Float32Array(w * h).fill(value)

  it('donne une netteté nulle à une image unie, haute à un damier', () => {
    expect(sharpnessScore(flat(64, 64), 64, 64)).toBe(0)
    const board = new Float32Array(64 * 64).map((_, i) => (((i % 64) + Math.floor(i / 64)) % 2 ? 255 : 0))
    expect(sharpnessScore(board, 64, 64)).toBeGreaterThan(10_000)
  })

  it('calcule une empreinte sur 64 bits, et la distance entre deux empreintes', () => {
    expect(visualHash(flat(90, 80), 90, 80)).toBe('0000000000000000')
    const ramp = new Float32Array(90 * 80).map((_, i) => i % 90)
    expect(visualHash(ramp, 90, 80)).toBe('ffffffffffffffff')
    expect(hashDistance('ff00000000000000', 'f000000000000001')).toBe(5)
  })

  it('réduit sans jamais agrandir', () => {
    expect(fitInside(6000, 4000, 3000)).toEqual([3000, 2000])
    expect(fitInside(200, 100, 400)).toEqual([200, 100])
  })

  it('regroupe les photos d’une rafale : même dossier, moins de 2 s, presque identiques', () => {
    const at = (s: string) => `2024-10-15T07:12:${s}`
    const bursts = assignBursts([
      { id: 'a', folder: 'Lions', takenAt: at('03.26'), visualHash: '0000000000000000' },
      { id: 'b', folder: 'Lions', takenAt: at('04.90'), visualHash: '0000000000000003' },
      { id: 'c', folder: 'Lions', takenAt: at('09.00'), visualHash: '0000000000000003' },
      { id: 'd', folder: 'Zèbres', takenAt: at('04.00'), visualHash: '0000000000000000' },
      { id: 'e', folder: 'Lions', takenAt: null, visualHash: '0000000000000000' },
    ])
    expect(Object.fromEntries(bursts)).toEqual({ a: 'a', b: 'a' })
  })
})
