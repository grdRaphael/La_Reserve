import { CATEGORIES } from '../../shared/catalog'
import {
  defaultWheelConfig,
  WHEEL_MAX_DEPTH,
  type WheelConfig,
  type WheelFolder,
  type WheelNode,
  walkWheel,
} from '../../shared/wheelConfig'
import type { WheelItem } from './wheel'

/**
 * Les changements de la roue (demande du 05/12), en fonctions pures : chacune
 * rend une nouvelle roue sans toucher à l'ancienne. `path` = les identifiants des dossiers
 * ouverts depuis la roue de départ ([] = la roue de départ elle-même).
 */

/** La clé d'une case : unique dans son dossier (un tag peut être dans plusieurs dossiers). */
export function nodeKey(node: WheelNode): string {
  return node.type === 'tags' || node.type === 'search' ? node.type : `${node.type}:${node.id}`
}

/** La case de la roue réglée qui correspond à ce qu'on voit dans l'éventail. */
export function caseKey(item: WheelItem): string | null {
  if (item.kind === 'subject') return `subject:${item.subject.id}`
  if (item.kind === 'quick') return `tag:${item.tag.id}`
  if (item.kind === 'category' || item.kind === 'group') return `folder:${item.id}`
  if (item.kind === 'tags' || item.kind === 'search') return item.kind
  return null
}

/** Les cases d'un dossier (ou de la roue de départ). */
export function childrenAt(config: WheelConfig, path: string[]): WheelNode[] | null {
  let nodes = config.root
  for (const id of path) {
    const folder = nodes.find((node): node is WheelFolder => node.type === 'folder' && node.id === id)
    if (!folder) return null
    nodes = folder.children
  }
  return nodes
}

function mapChildren(
  nodes: WheelNode[],
  path: string[],
  change: (nodes: WheelNode[]) => WheelNode[],
): WheelNode[] {
  const [head, ...rest] = path
  if (head === undefined) return change(nodes)
  return nodes.map((node) =>
    node.type === 'folder' && node.id === head
      ? { ...node, children: mapChildren(node.children, rest, change) }
      : node,
  )
}

/** Change les cases d'un dossier. */
export function updateChildren(
  config: WheelConfig,
  path: string[],
  change: (nodes: WheelNode[]) => WheelNode[],
): WheelConfig {
  return { ...config, root: mapChildren(config.root, path, change) }
}

/** Un tag (fourni ou perso) : lui seul peut être dans plusieurs dossiers (retour du 07/12). */
function isTag(node: WheelNode): boolean {
  return node.type === 'subject' || node.type === 'tag'
}

/** Retire une case de partout où elle est (sans la marquer « retirée »). */
function without(nodes: WheelNode[], key: string): WheelNode[] {
  return nodes
    .filter((node) => nodeKey(node) !== key)
    .map((node) => (node.type === 'folder' ? { ...node, children: without(node.children, key) } : node))
}

/** Déplace une case dans son dossier (glisser-déposer). */
export function reorder(config: WheelConfig, path: string[], from: number, to: number): WheelConfig {
  return updateChildren(config, path, (nodes) => {
    if (from === to || !nodes[from] || to < 0 || to >= nodes.length) return nodes
    const next = [...nodes]
    const [moved] = next.splice(from, 1)
    if (moved) next.splice(to, 0, moved)
    return next
  })
}

/** Les sujets d'une case (le sujet lui-même, ou tous ceux d'un dossier). */
function subjectsIn(node: WheelNode): string[] {
  const ids: string[] = []
  walkWheel([node], (inner) => {
    if (inner.type === 'subject') ids.push(inner.id)
  })
  return ids
}

/**
 * Ajoute une case à la fin d'un dossier. Un tag déjà ailleurs y reste aussi ; « Mes tags » et
 * « Chercher » n'ont qu'une place, ils sont déplacés. Un tag retiré de la roue revient.
 */
export function addNode(config: WheelConfig, path: string[], node: WheelNode): WheelConfig {
  const key = nodeKey(node)
  const single = node.type === 'tags' || node.type === 'search'
  const cleaned = single ? { ...config, root: without(config.root, key) } : config
  const back = new Set(subjectsIn(node))
  return {
    ...updateChildren(cleaned, path, (nodes) => [...nodes.filter((item) => nodeKey(item) !== key), node]),
    hidden: config.hidden.filter((id) => !back.has(id)),
  }
}

/**
 * Retire une case de son dossier. Ses tags qui ne sont plus nulle part sont notés « retirés » :
 * sans ça, ils reviendraient seuls dans le dossier de leur catégorie. Un dossier est gardé de côté, avec
 * son contenu : on peut le remettre (« Hors de la roue »).
 */
export function removeAt(config: WheelConfig, path: string[], index: number): WheelConfig {
  const node = childrenAt(config, path)?.[index]
  if (!node) return config
  const left = updateChildren(config, path, (nodes) => nodes.filter((_, i) => i !== index))
  const gone = subjectsIn(node).filter((id) => placementOf(left, `subject:${id}`) === null)
  return {
    ...left,
    hidden: [...config.hidden, ...gone.filter((id) => !config.hidden.includes(id))],
    ...(node.type === 'folder' && { shelf: [...(config.shelf ?? []), node] }),
  }
}

/** Combien de niveaux une case occupe sous elle (0 = une case seule ou un dossier vide). */
function heightOf(node: WheelNode): number {
  if (node.type !== 'folder' || node.children.length === 0) return 0
  return 1 + Math.max(...node.children.map(heightOf))
}

/** Peut-on créer un dossier ici ? (ses cases ne doivent pas dépasser le dernier niveau) */
export function canAddFolder(path: string[]): boolean {
  return path.length + 1 < WHEEL_MAX_DEPTH
}

/** Peut-on mettre cette case dans ce dossier ? (pas un dossier dans lui-même, pas trop profond) */
export function canMoveTo(config: WheelConfig, fromPath: string[], index: number, toPath: string[]): boolean {
  const node = childrenAt(config, fromPath)?.[index]
  if (!node || childrenAt(config, toPath) === null) return false
  if (toPath.length === fromPath.length && toPath.every((id, i) => id === fromPath[i])) return false
  if (node.type === 'folder' && toPath.includes(node.id)) return false
  // Posée au niveau toPath.length, sa case la plus profonde doit rester dans la limite.
  return toPath.length + heightOf(node) < WHEEL_MAX_DEPTH
}

/** Déplace une case dans un autre dossier (à la fin). */
export function moveTo(
  config: WheelConfig,
  fromPath: string[],
  index: number,
  toPath: string[],
): WheelConfig {
  if (!canMoveTo(config, fromPath, index, toPath)) return config
  const node = childrenAt(config, fromPath)?.[index]
  if (!node) return config
  const removed = updateChildren(config, fromPath, (nodes) => nodes.filter((_, i) => i !== index))
  const key = nodeKey(node)
  return updateChildren(removed, toPath, (nodes) => [...nodes.filter((item) => nodeKey(item) !== key), node])
}

/** Renomme un dossier, change son emoji, sa couleur ou ce qu'il reçoit. */
export function updateFolder(
  config: WheelConfig,
  path: string[],
  index: number,
  patch: Partial<Pick<WheelFolder, 'label' | 'emoji' | 'color' | 'category' | 'collects'>>,
): WheelConfig {
  return updateChildren(config, path, (nodes) =>
    nodes.map((node, i) => {
      if (i !== index || node.type !== 'folder') return node
      const next: WheelFolder = { ...node, ...patch }
      // « undefined » retire le réglage (le fichier enregistré reste propre).
      if (next.category === undefined) delete next.category
      if (next.collects === undefined) delete next.collects
      return next
    }),
  )
}

/** Où est cette case dans la roue ? (le chemin de son dossier, ou rien) */
export function placementOf(config: WheelConfig, key: string): string[] | null {
  const search = (nodes: WheelNode[], path: string[]): string[] | null => {
    for (const node of nodes) {
      if (nodeKey(node) === key) return path
      if (node.type === 'folder') {
        const found = search(node.children, [...path, node.id])
        if (found) return found
      }
    }
    return null
  }
  return search(config.root, [])
}

/** Tous les dossiers, dans l'ordre de l'arbre, pour « Déplacer vers… ». */
export function allFolders(config: WheelConfig): { path: string[]; folder: WheelFolder }[] {
  const list: { path: string[]; folder: WheelFolder }[] = []
  const visit = (nodes: WheelNode[], path: string[]) => {
    for (const node of nodes) {
      if (node.type !== 'folder') continue
      const inner = [...path, node.id]
      list.push({ path: inner, folder: node })
      visit(node.children, inner)
    }
  }
  visit(config.root, [])
  return list
}

/** Un identifiant de dossier libre (« dossier-3f9a2c »). */
export function newFolderId(config: WheelConfig, random: () => number = Math.random): string {
  const used = new Set(allFolders(config).map(({ folder }) => folder.id))
  walkWheel(config.shelf ?? [], (node) => {
    if (node.type === 'folder') used.add(node.id)
  })
  for (;;) {
    const id = `dossier-${Math.floor(random() * 0xffffff)
      .toString(16)
      .padStart(6, '0')}`
    if (!used.has(id)) return id
  }
}

// ── Dossiers et tags : hors de la roue, remettre, supprimer (retour du 07/12) ───────

const DEFAULTS = allFolders(defaultWheelConfig())

/** Un dossier fourni avec l'app : il se retire de la roue, mais ne se supprime pas. */
export function isBuiltInFolder(folder: WheelFolder): boolean {
  return folder.category !== undefined || DEFAULTS.some((entry) => entry.folder.id === folder.id)
}

/** Sans les dossiers (et « Mes tags », « Chercher ») déjà placés ailleurs : ils n'ont qu'une place. */
function pruned(folder: WheelFolder, taken: ReadonlySet<string>): WheelFolder {
  return {
    ...folder,
    children: folder.children
      .filter((node) => isTag(node) || !taken.has(nodeKey(node)))
      .map((node) => (node.type === 'folder' ? pruned(node, taken) : node)),
  }
}

/**
 * Les dossiers qu'on peut remettre sur la roue : ceux qu'on a retirés, et les dossiers fournis
 * qui n'y sont plus.
 */
export function shelvedFolders(config: WheelConfig): WheelFolder[] {
  const known = new Set<string>()
  const categories = new Set<string>()
  const taken = new Set<string>()
  walkWheel(config.root, (node) => taken.add(nodeKey(node)))
  const aside = new Set(taken)
  walkWheel(config.shelf ?? [], (node) => aside.add(nodeKey(node)))
  walkWheel([...config.root, ...(config.shelf ?? [])], (node) => {
    if (node.type !== 'folder') return
    known.add(node.id)
    if (node.category) categories.add(node.category)
  })
  const missing = CATEGORIES.filter(({ id }) => !categories.has(id) && !known.has(id)).map(
    (category): WheelFolder =>
      DEFAULTS.find(({ folder }) => folder.id === category.id)?.folder ?? {
        type: 'folder',
        id: category.id,
        label: category.label,
        emoji: category.emoji,
        color: category.color,
        category: category.id,
        children: [],
      },
  )
  return [
    ...(config.shelf ?? []).map((folder) => pruned(folder, taken)),
    ...missing.map((folder) => pruned(folder, aside)),
  ]
}

/** Peut-on remettre ce dossier ici, sans dépasser le dernier niveau ? */
export function canRestoreTo(folder: WheelFolder, path: string[]): boolean {
  return canAddFolder(path) && path.length + heightOf(folder) < WHEEL_MAX_DEPTH
}

/** Remet sur la roue un dossier gardé de côté (ou un dossier fourni qui n'y est plus). */
export function restoreFolder(config: WheelConfig, path: string[], id: string): WheelConfig {
  const folder = shelvedFolders(config).find((item) => item.id === id)
  if (!folder || !canRestoreTo(folder, path)) return config
  const { shelf, ...rest } = addNode(config, path, folder)
  const left = (shelf ?? []).filter((item) => item.id !== id)
  return left.length > 0 ? { ...rest, shelf: left } : rest
}

/** Le dossier de la roue où un tag fourni a sa place d'origine (« Lion » → Big Five), s'il y est encore. */
function homeOf(config: WheelConfig, subjectId: string): string[] | null {
  const home = DEFAULTS.find(({ folder }) =>
    folder.children.some((node) => node.type === 'subject' && node.id === subjectId),
  )
  return home ? (allFolders(config).find(({ folder }) => folder.id === home.folder.id)?.path ?? null) : null
}

/** Remet un tag fourni à sa place d'origine (il était masqué partout). Sans place : son thème le reçoit. */
export function bringBack(config: WheelConfig, subjectId: string): WheelConfig {
  const home = homeOf(config, subjectId)
  return home ? addNode(config, home, { type: 'subject', id: subjectId }) : config
}

/**
 * Supprime pour de bon un dossier créé dans l'app (sur la roue ou de côté). Ses tags ne sont
 * pas perdus : les fournis retrouvent leur dossier d'origine, les perso restent dans « Mes tags ».
 */
export function deleteFolder(config: WheelConfig, id: string): WheelConfig {
  const all = [...config.root, ...(config.shelf ?? [])]
  let target: WheelFolder | null = null
  walkWheel(all, (node) => {
    if (node.type === 'folder' && node.id === id) target = node
  })
  if (!target) return config
  const freed = new Set(subjectsIn(target))
  const key = `folder:${id}`
  const shelf = without(config.shelf ?? [], key) as WheelFolder[]
  const { shelf: _old, ...rest } = config
  let next: WheelConfig = {
    ...rest,
    root: without(config.root, key),
    hidden: config.hidden.filter((subject) => !freed.has(subject)),
    ...(shelf.length > 0 && { shelf }),
  }
  for (const subject of freed) {
    const home = homeOf(next, subject)
    if (home && !placementOf(next, `subject:${subject}`))
      next = addNode(next, home, { type: 'subject', id: subject })
  }
  return next
}

/** Enlève un tag de la roue et des dossiers de côté (il vient d'être supprimé). */
export function forgetTag(config: WheelConfig, id: string): WheelConfig {
  const clean = (nodes: WheelNode[]) => without(without(nodes, `tag:${id}`), `subject:${id}`)
  return {
    ...config,
    root: clean(config.root),
    hidden: config.hidden.filter((hidden) => hidden !== id),
    ...(config.shelf && { shelf: clean(config.shelf) as WheelFolder[] }),
  }
}

/** Retire de la roue un tag arrivé tout seul dans un dossier. */
export function hideSubject(config: WheelConfig, id: string): WheelConfig {
  return config.hidden.includes(id) ? config : { ...config, hidden: [...config.hidden, id] }
}

/**
 * Les tags retirés de la roue, rangés par dossier (clé : l'identifiant du dossier, '' pour la
 * roue de départ) : celui d'origine, sinon celui de leur thème. Ceux d'un dossier de côté
 * reviendront avec lui.
 */
export function removedSubjects<T extends { id: string; category: string | null }>(
  config: WheelConfig,
  subjects: readonly T[],
): Map<string, T[]> {
  const waiting = new Set((config.shelf ?? []).flatMap(subjectsIn))
  const folders = allFolders(config)
  const result = new Map<string, T[]>()
  for (const subject of subjects) {
    if (!config.hidden.includes(subject.id) || waiting.has(subject.id)) continue
    const home =
      homeOf(config, subject.id)?.at(-1) ??
      folders.find(({ folder }) => subject.category && folder.collects === subject.category)?.folder.id ??
      folders.find(({ folder }) => subject.category && folder.category === subject.category)?.folder.id ??
      ''
    result.set(home, [...(result.get(home) ?? []), subject])
  }
  return result
}
