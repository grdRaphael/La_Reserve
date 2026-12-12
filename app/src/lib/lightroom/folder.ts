/**
 * Rapporter le tri sur le disque dur, depuis l'app sur l'ordinateur (ticket n°48), avec le
 * sélecteur de dossier de Chrome et Edge :
 * - écrire un .xmp à côté de chaque original (les originaux ne sont jamais modifiés) ;
 * - ou copier une sélection (originaux + .xmp) dans un autre dossier, à importer dans Lightroom.
 * Toujours en deux temps : un aperçu de ce qui va être fait, puis l'écriture, après accord.
 */
import { JPG_EXTENSIONS, RAW_EXTENSIONS, splitExtension } from '../import/scan'
import { buildXmp, type Decision, hasDecision, hasRaw, isOurXmp } from './xmp'

/** Ce qu'il nous faut d'un dossier choisi (FileSystemDirectoryHandle). */
export type Dir = {
  name: string
  values(): AsyncIterable<{ kind: 'file' | 'directory'; name: string }>
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<Dir>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>
}

export type FileHandle = {
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }>
}

type Listing = { dir: Dir; files: Map<string, string> }

/** Retrouve les dossiers des photos sans relire deux fois le même. */
class Finder {
  private readonly cache = new Map<string, Promise<Listing | null>>()

  constructor(private readonly root: Dir) {}

  /** Le dossier (« 2024/Lions ») et ses fichiers, par nom en minuscules. */
  listing(path: string): Promise<Listing | null> {
    let found = this.cache.get(path)
    if (!found) {
      found = this.load(path)
      this.cache.set(path, found)
    }
    return found
  }

  private async load(path: string): Promise<Listing | null> {
    let dir = this.root
    try {
      for (const part of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part)
    } catch {
      return null
    }
    const files = new Map<string, string>()
    for await (const entry of dir.values())
      if (entry.kind === 'file') files.set(entry.name.toLowerCase(), entry.name)
    return { dir, files }
  }
}

function split(sourcePath: string): [dir: string, stem: string] {
  const slash = sourcePath.lastIndexOf('/')
  return slash < 0 ? ['', sourcePath] : [sourcePath.slice(0, slash), sourcePath.slice(slash + 1)]
}

/** Les originaux d'une photo dans un dossier : le RAW et le JPG, avec leur vrai nom. */
function originals(listing: Listing, stem: string): { raw: string | null; jpg: string | null } {
  let raw: string | null = null
  let jpg: string | null = null
  const lower = stem.toLowerCase()
  for (const [key, name] of listing.files) {
    const [fileStem, ext] = splitExtension(key)
    if (fileStem !== lower) continue
    if (RAW_EXTENSIONS.has(ext)) raw = name
    else if (JPG_EXTENSIONS.has(ext)) jpg = name
  }
  return { raw, jpg }
}

// ── Écrire les .xmp à côté des originaux ────────────────────────────────────

export type XmpAction =
  /** Nouveau fichier .xmp. */
  | 'create'
  /** Un .xmp de l'app, à mettre à jour avec le tri actuel. */
  | 'update'
  /** Déjà à jour. */
  | 'same'
  /** Un .xmp de Lightroom (réglages de retouche) : on n'y touche pas. */
  | 'keep'
  /** L'original n'est pas dans ce dossier (disque débranché, photo déplacée…). */
  | 'missing'

export type XmpTask = {
  decision: Decision
  action: XmpAction
  xmp: string
  listing: Listing | null
  name: string
}

export type XmpPlan = {
  tasks: XmpTask[]
  /** Photos en JPG seul : Lightroom ne lit pas de .xmp à côté d'un JPG. */
  jpgOnly: number
  /** Photos pas encore triées : rien à écrire. */
  unsorted: number
}

export function countActions(tasks: XmpTask[]): Record<XmpAction, number> {
  const counts: Record<XmpAction, number> = { create: 0, update: 0, same: 0, keep: 0, missing: 0 }
  for (const task of tasks) counts[task.action]++
  return counts
}

/** L'aperçu : ce qui sera fait pour chaque photo triée, sans rien écrire. */
export async function planXmp(
  root: Dir,
  decisions: Decision[],
  onProgress?: (done: number, total: number) => void,
): Promise<XmpPlan> {
  const finder = new Finder(root)
  const sorted = decisions.filter(hasDecision)
  const withRaw = sorted.filter(hasRaw)
  const tasks: XmpTask[] = []
  for (const decision of withRaw) {
    const [dirPath, stem] = split(decision.sourcePath)
    const listing = await finder.listing(dirPath)
    const xmp = buildXmp(decision)
    const name = `${stem}.xmp`
    const found = listing ? originals(listing, stem) : null
    if (!listing || !found?.raw) {
      tasks.push({ decision, action: 'missing', xmp, listing, name })
    } else {
      const existing = listing.files.get(name.toLowerCase())
      let action: XmpAction = 'create'
      let finalName = name
      if (existing) {
        finalName = existing
        const content = await (await (await listing.dir.getFileHandle(existing)).getFile()).text()
        action = !isOurXmp(content) ? 'keep' : content === xmp ? 'same' : 'update'
      }
      tasks.push({ decision, action, xmp, listing, name: finalName })
    }
    onProgress?.(tasks.length, withRaw.length)
  }
  return { tasks, jpgOnly: sorted.length - withRaw.length, unsorted: decisions.length - sorted.length }
}

/** Écrit les .xmp prévus (nouveaux et mises à jour), après l'accord donné sur l'aperçu. */
export async function writeXmp(
  tasks: XmpTask[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ written: number; failed: { path: string; message: string }[] }> {
  const todo = tasks.filter((task) => task.action === 'create' || task.action === 'update')
  const failed: { path: string; message: string }[] = []
  let written = 0
  for (const task of todo) {
    try {
      if (!task.listing) throw new Error('dossier introuvable')
      const handle = await task.listing.dir.getFileHandle(task.name, { create: true })
      const writer = await handle.createWritable()
      await writer.write(task.xmp)
      await writer.close()
      written++
    } catch (err) {
      failed.push({
        path: task.decision.sourcePath,
        message: err instanceof Error ? err.message : String(err),
      })
    }
    onProgress?.(written + failed.length, todo.length)
  }
  return { written, failed }
}

// ── Copier une sélection avec ses .xmp ──────────────────────────────────────

export type Selection = 'kept' | 'expo' | 'insta'

export const SELECTIONS: Record<Selection, { label: string; detail: string }> = {
  kept: { label: 'Toutes les photos gardées', detail: 'Triées, sans les écartées' },
  expo: { label: 'Expo', detail: 'Les photos marquées Expo' },
  insta: { label: 'Insta', detail: 'Les photos marquées Insta' },
}

export function selectDecisions(decisions: Decision[], selection: Selection): Decision[] {
  return decisions.filter((d) =>
    selection === 'kept' ? d.status === 'sorted' : d.status === 'sorted' && d.usages.includes(selection),
  )
}

export type CopyTask = {
  decision: Decision
  /** Les fichiers à copier (RAW, JPG) et leur taille. */
  files: { name: string; size: number }[]
  listing: Listing | null
}

export type CopyPlan = { tasks: CopyTask[]; missing: Decision[]; bytes: number }

/** L'aperçu de la copie : les originaux retrouvés et la place nécessaire. */
export async function planCopy(
  source: Dir,
  decisions: Decision[],
  onProgress?: (done: number, total: number) => void,
): Promise<CopyPlan> {
  const finder = new Finder(source)
  const tasks: CopyTask[] = []
  const missing: Decision[] = []
  let bytes = 0
  let done = 0
  for (const decision of decisions) {
    const [dirPath, stem] = split(decision.sourcePath)
    const listing = await finder.listing(dirPath)
    const found = listing ? originals(listing, stem) : null
    const names = [found?.raw, found?.jpg].filter((name): name is string => Boolean(name))
    if (!listing || names.length === 0) {
      missing.push(decision)
    } else {
      const files = await Promise.all(
        names.map(async (name) => ({
          name,
          size: (await (await listing.dir.getFileHandle(name)).getFile()).size,
        })),
      )
      bytes += files.reduce((sum, file) => sum + file.size, 0)
      tasks.push({ decision, files, listing })
    }
    onProgress?.(++done, decisions.length)
  }
  return { tasks, missing, bytes }
}

async function subfolder(root: Dir, path: string): Promise<Dir> {
  let dir = root
  for (const part of path.split('/').filter(Boolean))
    dir = await dir.getDirectoryHandle(part, { create: true })
  return dir
}

async function sizeOf(dir: Dir, name: string): Promise<number | null> {
  try {
    return (await (await dir.getFileHandle(name)).getFile()).size
  } catch {
    return null
  }
}

/**
 * Copie les originaux choisis et leur .xmp dans le dossier de destination, en gardant les
 * sous-dossiers (deux photos peuvent porter le même nom dans deux sorties). Un fichier déjà
 * copié (même taille) n'est pas recopié : on peut relancer une copie interrompue.
 */
export async function copySelection(
  tasks: CopyTask[],
  destination: Dir,
  onProgress?: (bytesDone: number, filesDone: number) => void,
): Promise<{ copied: number; skipped: number; failed: { path: string; message: string }[] }> {
  let bytesDone = 0
  let filesDone = 0
  let copied = 0
  let skipped = 0
  const failed: { path: string; message: string }[] = []
  for (const task of tasks) {
    try {
      if (!task.listing) throw new Error('dossier introuvable')
      const target = await subfolder(destination, split(task.decision.sourcePath)[0])
      for (const file of task.files) {
        if ((await sizeOf(target, file.name)) === file.size) {
          skipped++
        } else {
          const original = await (await task.listing.dir.getFileHandle(file.name)).getFile()
          const writer = await (await target.getFileHandle(file.name, { create: true })).createWritable()
          await writer.write(original)
          await writer.close()
          copied++
        }
        bytesDone += file.size
        filesDone++
        onProgress?.(bytesDone, filesDone)
      }
      if (hasRaw(task.decision)) {
        const writer = await (
          await target.getFileHandle(`${split(task.decision.sourcePath)[1]}.xmp`, { create: true })
        ).createWritable()
        await writer.write(buildXmp(task.decision))
        await writer.close()
      }
    } catch (err) {
      failed.push({
        path: task.decision.sourcePath,
        message: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return { copied, skipped, failed }
}
