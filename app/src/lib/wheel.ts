import type { TagDto } from '../../shared/api'
import type { CategoryId } from '../../shared/catalog'
import {
  CUSTOM_LABEL,
  TAGS_PATH,
  type WheelConfig,
  type WheelFolder,
  type WheelNode,
  walkWheel,
} from '../../shared/wheelConfig'
import type { SubjectOption } from './subjectSuggestions'

/** Une étiquette perso (défaut, ambiance, libre) proposée dans la roue. */
export type QuickTagOption = Pick<TagDto, 'id' | 'label' | 'emoji' | 'color' | 'kind'>

/**
 * La roue des sujets (ticket n°30), sur l'idée des roues d'armes des jeux vidéo et des
 * « marking menus » : catégorie, puis (pour les animaux) famille, puis sujet. Chaque roue a
 * au plus 8 cases, et chaque sujet garde toujours la même place : avec l'habitude, le
 * geste devient un réflexe (Kurtenbach et Buxton : 3,5 fois plus rapide qu'un menu).
 * Depuis le 05/12, l'arbre se règle (écran « Ma roue », voir shared/wheelConfig.ts).
 */

/** Une bulle rangée dans un dossier, montrée en petit sur celui-ci. */
export type Peek = { emoji: string; color: string }

export type WheelItem =
  | {
      kind: 'category'
      id: string
      category: CategoryId
      label: string
      emoji: string
      color: string
      hasSubjects: boolean
      peek?: Peek[]
    }
  | { kind: 'group'; id: string; label: string; emoji: string; color: string; peek?: Peek[] }
  | { kind: 'subject'; subject: SubjectOption }
  | { kind: 'more'; page: number }
  | { kind: 'search' }
  | { kind: 'back' }
  | { kind: 'close' }
  /** Le dossier des étiquettes perso (retour du 04/12 : elles quittent le haut de l'écran). */
  | { kind: 'tags'; id: 'tags'; label: string; emoji: string; color: string; peek?: Peek[] }
  | { kind: 'quick'; tag: QuickTagOption }
  | { kind: 'create' }

/** Ce qu'il faut pour construire la roue : ses réglages, les sujets et les étiquettes perso. */
export type WheelSource = {
  config: WheelConfig
  subjects: SubjectOption[]
  /** Étiquettes perso, dans l'ordre voulu pour leur dossier (les plus utilisées d'abord). */
  quickTags: QuickTagOption[]
}

/** Au-delà, une roue devient difficile à viser. */
export const WHEEL_MAX = 8

export const TAGS_ITEM = {
  kind: 'tags',
  id: TAGS_PATH,
  label: CUSTOM_LABEL,
  emoji: '🏷️',
  color: '#9D7BD8',
} as const satisfies WheelItem

/** Une liste trop longue pour une roue : 7 cases et « Plus… », page par page. */
function paginate(items: WheelItem[], page: number): WheelItem[] {
  if (items.length <= WHEEL_MAX) return items
  const perPage = WHEEL_MAX - 1
  const pages = Math.ceil(items.length / perPage)
  const start = (page % pages) * perPage
  return [...items.slice(start, start + perPage), { kind: 'more', page: (page + 1) % pages }]
}

/**
 * Où vont les sujets qui ne sont nulle part dans l'arbre (créés pendant le tri, ou arrivés
 * après les réglages) : dans le dossier qui « reçoit » leur catégorie, sinon dans le
 * dossier de leur catégorie. Ceux qu'on a retirés de la roue restent dehors.
 */
export function collectedSubjects(source: WheelSource): Map<string, SubjectOption[]> {
  const placed = new Set<string>()
  const byCollect = new Map<string, string>()
  const byCategory = new Map<string, string>()
  walkWheel(source.config.root, (node) => {
    if (node.type === 'subject') placed.add(node.id)
    if (node.type !== 'folder') return
    if (node.collects && !byCollect.has(node.collects)) byCollect.set(node.collects, node.id)
    if (node.category && !byCategory.has(node.category)) byCategory.set(node.category, node.id)
  })
  const hidden = new Set(source.config.hidden)
  const result = new Map<string, SubjectOption[]>()
  const loose = source.subjects
    .filter((subject) => !placed.has(subject.id) && !hidden.has(subject.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)
  for (const subject of loose) {
    const category = subject.category ?? ''
    const folder = byCollect.get(category) ?? byCategory.get(category)
    if (folder) result.set(folder, [...(result.get(folder) ?? []), subject])
  }
  return result
}

/** De quoi reconnaître un dossier : ses premières bulles. */
const peekOf = (items: WheelItem[]): Peek[] =>
  items.slice(0, WHEEL_MAX).map((item) => ({ emoji: wheelEmoji(item), color: wheelColor(item) }))

/** Les cases d'un dossier (ou de la roue de départ), sans les cases dont le sujet n'existe plus. */
function resolve(
  nodes: WheelNode[],
  folderId: string | null,
  source: WheelSource,
  extras: Map<string, SubjectOption[]>,
): WheelItem[] {
  const items: WheelItem[] = []
  for (const node of nodes) {
    if (node.type === 'folder') {
      const inside = resolve(node.children, node.id, source, extras)
      const peek = peekOf(inside)
      if (node.category) {
        items.push({
          kind: 'category',
          id: node.id,
          category: node.category,
          label: node.label,
          emoji: node.emoji,
          color: node.color,
          hasSubjects: inside.length > 0,
          peek,
        })
      } else {
        items.push({
          kind: 'group',
          id: node.id,
          label: node.label,
          emoji: node.emoji,
          color: node.color,
          peek,
        })
      }
    } else if (node.type === 'subject') {
      const subject = source.subjects.find((item) => item.id === node.id)
      if (subject) items.push({ kind: 'subject', subject })
    } else if (node.type === 'tag') {
      const tag = source.quickTags.find((item) => item.id === node.id)
      if (tag) items.push({ kind: 'quick', tag })
    } else if (node.type === 'tags') {
      items.push({ ...TAGS_ITEM, peek: peekOf(source.quickTags.map((tag) => ({ kind: 'quick', tag }))) })
    } else {
      items.push({ kind: 'search' })
    }
  }
  if (folderId) {
    for (const subject of extras.get(folderId) ?? []) items.push({ kind: 'subject', subject })
  }
  return items
}

/** Le dossier au bout du chemin (identifiants des dossiers ouverts l'un après l'autre). */
export function folderAt(config: WheelConfig, path: string[]): WheelFolder | null {
  let nodes = config.root
  let folder: WheelFolder | null = null
  for (const id of path) {
    folder = nodes.find((node): node is WheelFolder => node.type === 'folder' && node.id === id) ?? null
    if (!folder) return null
    nodes = folder.children
  }
  return folder
}

/**
 * Les cases de la roue au niveau `path` : [] = la roue de départ, ['animals'] = le dossier
 * Animaux, ['animals', 'big-five'] = ses Big Five, ['tags'] = les étiquettes perso.
 * « page » sert aux listes de plus de 8 cases.
 */
export function wheelItems(source: WheelSource, path: string[], page = 0): WheelItem[] {
  if (path[0] === TAGS_PATH) {
    // Les étiquettes perso, les plus utilisées d'abord, et de quoi en créer une.
    return paginate(
      [...source.quickTags.map((tag): WheelItem => ({ kind: 'quick', tag })), { kind: 'create' }],
      page,
    )
  }
  const extras = collectedSubjects(source)
  if (path.length === 0) return paginate(resolve(source.config.root, null, source, extras), page)
  const folder = folderAt(source.config, path)
  if (!folder) return []
  return paginate(resolve(folder.children, folder.id, source, extras), page)
}

/** Les noms des dossiers ouverts (« Animaux › Big Five »). */
export function wheelTrail(config: WheelConfig, path: string[]): string[] {
  return path.map((id, depth) => {
    if (id === TAGS_PATH) return TAGS_ITEM.label
    return folderAt(config, path.slice(0, depth + 1))?.label ?? ''
  })
}

/** Étiquette d'une case (pour le centre de la roue et les lecteurs d'écran). */
export function wheelLabel(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.label
  if (item.kind === 'more') return 'Plus…'
  if (item.kind === 'search') return 'Chercher'
  if (item.kind === 'back') return 'Retour'
  if (item.kind === 'close') return 'Fermer'
  if (item.kind === 'quick') return item.tag.label
  if (item.kind === 'create') return 'Nouveau'
  return item.label
}

export function wheelEmoji(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.emoji ?? '🏷️'
  if (item.kind === 'more') return '➕'
  if (item.kind === 'search') return '⌨️'
  if (item.kind === 'back') return '↩︎'
  if (item.kind === 'close') return '✕'
  if (item.kind === 'quick') return item.tag.emoji ?? '🏷️'
  if (item.kind === 'create') return '＋'
  return item.emoji
}

export function wheelColor(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.color ?? '#8D99AE'
  if (item.kind === 'category' || item.kind === 'group' || item.kind === 'tags') return item.color
  if (item.kind === 'quick') return item.tag.color ?? '#8D99AE'
  if (item.kind === 'create') return '#7A7396'
  if (item.kind === 'close') return '#5A5470'
  if (item.kind === 'back') return '#7A7396'
  return '#8D99AE'
}

/** Un dossier : sa bulle est décorée (voir FolderDeco), un tag est une bulle seule (retour du 07/12). */
export function isFolderItem(item: WheelItem): item is Extract<WheelItem, { peek?: Peek[] }> {
  return item.kind === 'category' || item.kind === 'group' || item.kind === 'tags'
}

/** Une case qui ouvre une roue plus précise, au lieu de poser quelque chose. */
export function opensSubWheel(item: WheelItem): boolean {
  if (item.kind === 'back' || item.kind === 'close') return false
  return (
    item.kind === 'group' ||
    item.kind === 'more' ||
    item.kind === 'tags' ||
    (item.kind === 'category' && item.hasSubjects)
  )
}

// ── L'éventail (retour du 03/12) ────────────────────────────────────────────
//
// Une roue complète se cache en partie sous le pouce. L'éventail ne s'ouvre que d'un
// côté : vers la gauche quand le pouce est sur la moitié droite de l'écran, vers la
// droite sinon. On vise par proximité (la case la plus proche du doigt), et une case
// « Retour » remonte d'un niveau.

export type FanSide = 'left' | 'right'
export type Offset = { x: number; y: number }

/**
 * Les cases d'un niveau de l'éventail (retour du 03/12) : « Retour » au début de l'arc
 * (dès le deuxième niveau) et « Fermer » à la fin, placés comme les autres cases, jamais au
 * centre où le doigt arrive.
 */
export function fanItems(source: WheelSource, path: string[], page = 0): WheelItem[] {
  const items = wheelItems(source, path, page)
  return [...(path.length > 0 ? [{ kind: 'back' } as const] : []), ...items, { kind: 'close' }]
}

/** Retour et Fermer : ils n'agissent qu'au toucher ou au doigt relâché, jamais en passant dessus. */
export function isControl(item: WheelItem): boolean {
  return item.kind === 'back' || item.kind === 'close'
}

/** Place d'une case (px) et écart minimal entre deux cases. La bulle dessinée déborde un peu. */
export const FAN_ITEM = 54
export function bubbleDiameter(item: number): number {
  return item + 6
}
/** Place pour le nom, courbé autour de chaque case. */
const FAN_GAP = 10

/** Le pouce est-il sur la moitié droite ? L'éventail s'ouvre alors vers la gauche. */
export function fanSide(x: number, width: number): FanSide {
  return x > width / 2 ? 'left' : 'right'
}

/**
 * Position de chaque case par rapport au pouce, sur un arc qui évite le dessous du pouce
 * (en bas, du côté de la main). Plus il y a de cases, plus l'arc est grand.
 */
/** Distance visée entre le pouce et les cases (retour du 03/12 : pas trop loin du doigt). */
export const FAN_RADIUS = 115

export function fanLayout(count: number, side: FanSide, item: number = FAN_ITEM): Offset[] {
  if (count === 0) return []
  const spacing = item + FAN_GAP
  // On ouvre l'arc autant qu'il faut pour garder les cases près du pouce (jusqu'à 200°),
  // et on n'éloigne les cases que si l'arc ne suffit plus.
  const wanted = count === 1 ? 0 : (spacing * (count - 1)) / FAN_RADIUS
  const span = Math.min(Math.max(wanted, (80 * Math.PI) / 180), (200 * Math.PI) / 180)
  const radius = Math.max(FAN_RADIUS, count === 1 ? 0 : Math.ceil((spacing * (count - 1)) / span))
  const positions: Offset[] = []
  for (let index = 0; index < count; index += 1) {
    const t = count === 1 ? 0.5 : index / (count - 1)
    // Côté gauche : la première case à gauche, les suivantes remontent jusqu'au-dessus du
    // pouce ; l'arc finit un peu après la verticale. Côté droit : la même chose en miroir.
    const angle = (3 * Math.PI) / 2 + 0.35 - span + t * span
    const x = Math.cos(angle) * radius
    positions.push({ x: side === 'left' ? x : -x, y: Math.sin(angle) * radius })
  }
  return positions
}

/** La case la plus proche du doigt, s'il en est assez près. */
export function nearestItem(finger: Offset, positions: Offset[], reach = FAN_ITEM): number | null {
  let best: number | null = null
  let bestDistance = reach
  positions.forEach((point, index) => {
    const distance = Math.hypot(finger.x - point.x, finger.y - point.y)
    if (distance <= bestDistance) {
      bestDistance = distance
      best = index
    }
  })
  return best
}

/**
 * La plus grande taille de case, jusqu'à celle choisie, qui fait tenir toute la roue dans la
 * zone : avec beaucoup de cases, de grandes bulles sortiraient de l'écran.
 */
export function fitItem(
  wanted: number,
  layout: (item: number) => Offset[],
  box: { width: number; height: number },
  min: number = FAN_ITEM,
): number {
  for (let item = wanted; item > min; item -= 2) {
    const points = layout(item)
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const around = item + 44
    if (
      Math.max(...xs) - Math.min(...xs) + around <= box.width &&
      Math.max(...ys) - Math.min(...ys) + around <= box.height
    )
      return item
  }
  return min
}

/**
 * Où poser l'éventail pour qu'il tienne entièrement dans la zone (on garde le doigt comme
 * point de départ ; si l'éventail déborde, il glisse juste assez pour rester visible).
 */
export function fitAnchor(
  anchor: Offset,
  positions: Offset[],
  box: { width: number; height: number },
  item: number = FAN_ITEM,
): Offset {
  // La case et son nom courbé autour d'elle doivent tenir dans la zone.
  const margin = item / 2 + 22
  const xs = positions.map((point) => anchor.x + point.x)
  const ys = positions.map((point) => anchor.y + point.y)
  let dx = 0
  let dy = 0
  if (Math.min(...xs) < margin) dx = margin - Math.min(...xs)
  if (Math.max(...xs) > box.width - margin) dx = box.width - margin - Math.max(...xs)
  if (Math.min(...ys) < margin) dy = margin - Math.min(...ys)
  if (Math.max(...ys) > box.height - margin) dy = box.height - margin - Math.max(...ys)
  return { x: anchor.x + dx, y: anchor.y + dy }
}

/** Au-delà, le nom ne tient plus autour d'une case. */
const SHORT_MAX = 14

/**
 * Nom court pour l'éventail : « Antilope / gazelle / impala » → « Antilope »,
 * « Ciel et coucher de soleil » → « Ciel », « Lycaon (chien sauvage) » → « Lycaon ».
 * Le titre en haut garde le nom complet.
 */
export function shortLabel(label: string): string {
  const first = label.split(/ \/ | \(/)[0]?.trim() ?? label
  if (first.length <= SHORT_MAX) return first
  const head = first.split(/ et | de | d’| d'/)[0]?.trim() ?? first
  if (head.length <= SHORT_MAX) return head
  const last = head.split(' ').at(-1) ?? head
  return last.charAt(0).toUpperCase() + last.slice(1)
}
