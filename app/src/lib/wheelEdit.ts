import {
  WHEEL_MAX_DEPTH,
  type WheelConfig,
  type WheelFolder,
  type WheelNode,
  walkWheel,
} from '../../shared/wheelConfig'

/**
 * Les changements de l'écran « Ma roue » (demande du 05/12), en fonctions pures : chacune
 * rend une nouvelle roue sans toucher à l'ancienne. `path` = les identifiants des dossiers
 * ouverts depuis la roue de départ ([] = la roue de départ elle-même).
 */

/** La clé qui rend une case unique : un sujet ou une étiquette n'est qu'à un seul endroit. */
export function nodeKey(node: WheelNode): string {
  return node.type === 'tags' || node.type === 'search' ? node.type : `${node.type}:${node.id}`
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
 * Ajoute une case à la fin d'un dossier. Un sujet ou une étiquette déjà ailleurs dans la
 * roue y est déplacé (chacun garde une seule place) ; un sujet retiré revient.
 */
export function addNode(config: WheelConfig, path: string[], node: WheelNode): WheelConfig {
  const cleaned = node.type === 'folder' ? config : { ...config, root: without(config.root, nodeKey(node)) }
  const back = new Set(subjectsIn(node))
  return {
    ...updateChildren(cleaned, path, (nodes) => [...nodes, node]),
    hidden: config.hidden.filter((id) => !back.has(id)),
  }
}

/**
 * Retire une case de la roue. Ses sujets sont notés « retirés » : sans ça, ils
 * reviendraient seuls dans le dossier de leur catégorie. On les retrouve avec Chercher.
 */
export function removeAt(config: WheelConfig, path: string[], index: number): WheelConfig {
  const node = childrenAt(config, path)?.[index]
  if (!node) return config
  const gone = subjectsIn(node)
  return {
    ...updateChildren(config, path, (nodes) => nodes.filter((_, i) => i !== index)),
    hidden: [...config.hidden, ...gone.filter((id) => !config.hidden.includes(id))],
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
  return updateChildren(removed, toPath, (nodes) => [...nodes, node])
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
  for (;;) {
    const id = `dossier-${Math.floor(random() * 0xffffff)
      .toString(16)
      .padStart(6, '0')}`
    if (!used.has(id)) return id
  }
}

/** Ajoute une case à une place précise d'un dossier (glissée depuis le bac « À ajouter »). */
export function insertAt(config: WheelConfig, path: string[], node: WheelNode, index: number): WheelConfig {
  const added = addNode(config, path, node)
  const nodes = childrenAt(added, path) ?? []
  return reorder(added, path, nodes.length - 1, Math.max(0, Math.min(index, nodes.length - 1)))
}
