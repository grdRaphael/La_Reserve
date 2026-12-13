import type {
  LibraryChip,
  LibraryFolder,
  LibraryGroup,
  LibraryPhoto,
  LibraryPhotosResponse,
} from '../../shared/api'
import { photoContext } from './photoContext'

/** Les rangements de la pile de dossiers, dans l'ordre des puces « Ranger par ». */
export const GROUPS: { id: LibraryGroup; label: string; one: string }[] = [
  { id: 'subject', label: 'Sujets', one: 'Sujet' },
  { id: 'outing', label: 'Sorties', one: 'Sortie' },
  { id: 'tag', label: 'Tags', one: 'Tag' },
  { id: 'usage', label: 'Expo et Insta', one: 'Usage' },
  { id: 'love', label: 'Coups de cœur', one: 'Coup de cœur' },
]

export const CHIPS: { id: LibraryChip; label: string }[] = [
  { id: 'wow', label: 'Waouh' },
  { id: 'expo', label: 'Expo' },
  { id: 'insta', label: 'Insta' },
  { id: 'sharp', label: 'Nettes' },
]

/** Couleurs des dossiers qui n'en ont pas (sorties, tags créés sans couleur). */
const PALETTE = ['#F2A93B', '#B9C3D3', '#E76F51', '#D9A6CC', '#7FB7FF', '#8AB17D', '#F4D35E', '#2A9D8F']

export function folderColor(folder: LibraryFolder, index: number): string {
  return folder.color ?? PALETTE[index % PALETTE.length] ?? '#B9C3D3'
}

/** Texte foncé ou clair selon la couleur de la carte (luminance relative). */
export function inkFor(hex: string): 'dark' | 'light' {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1]
  if (!value) return 'dark'
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = Number.parseInt(value.slice(i, i + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.28 ? 'dark' : 'light'
}

/** Les dossiers d'un rangement, filtrés par la recherche (sans tenir compte des accents). */
export function foldersOf(folders: LibraryFolder[], group: LibraryGroup, search: string): LibraryFolder[] {
  const needle = normalize(search)
  return folders.filter((f) => f.group === group && (!needle || normalize(f.label).includes(needle)))
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export type GridItem =
  | { type: 'header'; key: string; title: string; count: number }
  | { type: 'row'; key: string; photos: { photo: LibraryPhoto; index: number }[] }

/**
 * Les lignes de la grille : un titre par sortie (photos gardées), puis les photos par
 * lignes de `columns`. Les photos écartées n'ont pas de titres.
 */
export function gridItems(photos: LibraryPhoto[], columns: number, withHeaders: boolean): GridItem[] {
  const items: GridItem[] = []
  let row: { photo: LibraryPhoto; index: number }[] = []
  let folder: string | null = null
  let header: { type: 'header'; key: string; title: string; count: number } | null = null
  const flush = () => {
    if (row.length > 0) items.push({ type: 'row', key: `r-${row[0]?.photo.id}`, photos: row })
    row = []
  }
  photos.forEach((photo, index) => {
    if (withHeaders && photo.folder !== folder) {
      flush()
      folder = photo.folder
      header = { type: 'header', key: `h-${photo.id}`, title: photoContext(photo), count: 0 }
      items.push(header)
    }
    if (header) header.count += 1
    row.push({ photo, index })
    if (row.length === columns) flush()
  })
  flush()
  return items
}

/** Côté le plus long de l'image « display » (DISPLAY_SIDE de l'import). */
const DISPLAY_SIDE = 2560

/** Taille de l'image « display » envoyée par l'import. */
export function displaySize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, DISPLAY_SIDE / Math.max(width, height, 1))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export function photosUrl(params: {
  status: 'sorted' | 'rejected'
  group?: LibraryGroup
  key?: string
  chips: LibraryChip[]
  offset: number
}): string {
  const query = new URLSearchParams({ status: params.status, offset: String(params.offset), limit: '120' })
  if (params.group && params.key !== undefined) {
    query.set('group', params.group)
    query.set('key', params.key)
  }
  if (params.chips.length > 0) query.set('chips', params.chips.join(','))
  return `/api/library/photos?${query}`
}

export type PhotosPage = LibraryPhotosResponse

// ── Retrier une photo depuis l'accueil : elle passe en tête du tri ─────────────────

const REOPEN_KEY = 'reserve:reopen'

export function setPendingReopen(photo: LibraryPhoto): void {
  try {
    sessionStorage.setItem(REOPEN_KEY, JSON.stringify(photo))
  } catch {
    // stockage indisponible : la photo reviendra plus tard dans la file
  }
}

export function takePendingReopen(): LibraryPhoto | null {
  try {
    const raw = sessionStorage.getItem(REOPEN_KEY)
    sessionStorage.removeItem(REOPEN_KEY)
    return raw ? (JSON.parse(raw) as LibraryPhoto) : null
  } catch {
    return null
  }
}
