/**
 * Import depuis l'app sur l'ordinateur (ticket n°14) : regroupe les fichiers d'une même photo
 * (paire .CR3 + .JPG). Même règle que le script (importer/reserve_import/scan.py), pour qu'une
 * photo garde le même identifiant, qu'elle soit importée par le script ou par l'app.
 */

export const RAW_EXTENSIONS = new Set(['.cr3', '.cr2', '.nef', '.arw', '.raf', '.dng'])
export const JPG_EXTENSIONS = new Set(['.jpg', '.jpeg'])
/** Dossiers à ignorer : corbeilles, dossiers système, sorties de logiciels photo. */
const IGNORED_DIRS = new Set(['$recycle.bin', 'system volume information', '.trash', '.trashes', '@eadir'])

/** Un fichier du dossier choisi : son chemin relatif (« 2024/Lions/IMG_1234.CR3 ») et son contenu. */
export type FileEntry = { path: string; file: File }

export type SourcePhoto = {
  /** Chemin relatif au dossier choisi, sans extension (« 2024/Lions/IMG_1234 »). */
  sourcePath: string
  /** Nom du dossier qui contient la photo (date, lieu et animaux de la sortie). */
  folder: string
  raw: File | null
  jpg: File | null
}

export function splitExtension(name: string): [stem: string, ext: string] {
  const dot = name.lastIndexOf('.')
  // Comme os.path.splitext : un nom qui commence par un point n'a pas d'extension.
  if (dot <= 0) return [name, '']
  return [name.slice(0, dot), name.slice(dot).toLowerCase()]
}

/** Un dossier à sauter : corbeille, dossier système ou caché. */
export function isIgnoredDir(name: string): boolean {
  return name.startsWith('.') || IGNORED_DIRS.has(name.toLowerCase())
}

/** Comparaison par points de code, comme le tri de Python (le même ordre que le script). */
export function byCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Toutes les photos du dossier choisi, triées par chemin. `rootName` est le nom du dossier
 * choisi : c'est le « dossier » des photos posées directement dedans.
 */
export function groupPhotos(entries: FileEntry[], rootName: string): SourcePhoto[] {
  const groups = new Map<string, { dir: string; stem: string; raw?: File; jpg?: File }>()
  for (const { path, file } of entries) {
    const parts = path.split('/').filter(Boolean)
    const name = parts.pop()
    if (!name || name.startsWith('._')) continue // fichiers fantômes créés par macOS sur les disques
    if (parts.some(isIgnoredDir)) continue
    const [stem, ext] = splitExtension(name)
    const kind = RAW_EXTENSIONS.has(ext) ? 'raw' : JPG_EXTENSIONS.has(ext) ? 'jpg' : null
    // Un fichier vide (copie ratée) ne compte pas : la photo garde son autre fichier, s'il y en a un.
    if (!kind || file.size === 0) continue
    const dir = parts.join('/')
    const key = `${dir}\u0000${stem}`
    const group = groups.get(key) ?? { dir, stem }
    group[kind] = file
    groups.set(key, group)
  }

  const photos: SourcePhoto[] = []
  for (const { dir, stem, raw, jpg } of groups.values()) {
    photos.push({
      sourcePath: dir ? `${dir}/${stem}` : stem,
      folder: dir ? (dir.split('/').pop() ?? rootName) : rootName,
      raw: raw ?? null,
      jpg: jpg ?? null,
    })
  }
  return photos.sort((a, b) => byCodePoint(a.sourcePath, b.sourcePath))
}

/** Identifiant stable : SHA-1 du chemin, 20 caractères (comme le script). */
export async function photoId(sourcePath: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(sourcePath))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 20)
}

export function sourceFormat(photo: SourcePhoto): 'CR3+JPG' | 'CR3' | 'JPG' {
  if (photo.raw && photo.jpg) return 'CR3+JPG'
  return photo.raw ? 'CR3' : 'JPG'
}

/** L'original de référence : le RAW s'il existe, sinon le JPG. */
export function mainFile(photo: SourcePhoto): File {
  const main = photo.raw ?? photo.jpg
  if (!main) throw new Error('photo sans fichier')
  return main
}

/** Le dossier parent d'un chemin (« 2024/Lions » pour « 2024/Lions/IMG_1 »). */
export function parentDir(sourcePath: string): string {
  const slash = sourcePath.lastIndexOf('/')
  return slash < 0 ? '' : sourcePath.slice(0, slash)
}

type DirHandle = {
  name: string
  values(): AsyncIterable<
    { kind: 'file'; name: string; getFile(): Promise<File> } | ({ kind: 'directory' } & DirHandle)
  >
}

/** Tous les fichiers photo d'un dossier choisi avec le sélecteur de dossier (Chrome, Edge). */
export async function walkDirectory(
  root: DirHandle,
  onFound?: (count: number) => void,
  prefix = '',
  found: FileEntry[] = [],
): Promise<FileEntry[]> {
  for await (const entry of root.values()) {
    if (entry.kind === 'directory') {
      if (!isIgnoredDir(entry.name)) await walkDirectory(entry, onFound, `${prefix}${entry.name}/`, found)
      continue
    }
    const [, ext] = splitExtension(entry.name)
    if (entry.name.startsWith('._') || !(RAW_EXTENSIONS.has(ext) || JPG_EXTENSIONS.has(ext))) continue
    found.push({ path: prefix + entry.name, file: await entry.getFile() })
    onFound?.(found.length)
  }
  return found
}

/** Les fichiers choisis avec <input webkitdirectory> : le chemin commence par le dossier choisi. */
export function entriesFromInput(files: FileList | File[]): { rootName: string; entries: FileEntry[] } {
  const entries: FileEntry[] = []
  let rootName = ''
  for (const file of Array.from(files)) {
    const relative = file.webkitRelativePath || file.name
    const slash = relative.indexOf('/')
    if (slash > 0) rootName ||= relative.slice(0, slash)
    entries.push({ path: slash > 0 ? relative.slice(slash + 1) : relative, file })
  }
  return { rootName, entries }
}
