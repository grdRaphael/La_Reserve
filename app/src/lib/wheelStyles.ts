import {
  FAN_ITEM,
  FAN_RADIUS,
  type Offset,
  opensSubWheel,
  type WheelItem,
  type WheelSource,
  wheelItems,
} from './wheel'

/**
 * Les styles de roue à essayer (retour du 06/12 : « mettre toutes les sortes de roues
 * possibles, et dans un menu de réglage, je peux sélectionner celle que j'ai envie »).
 * Trois styles maison (l'éventail, en verre, en anneau) et trois tirés des bibliothèques
 * trouvées le 03/12 (Pie Menu, ray-menu en parts ou en bulles).
 */
export type WheelStyleId = 'fan' | 'glass' | 'ring' | 'pie' | 'ray-slices' | 'ray-bubbles'

export const WHEEL_STYLES: readonly {
  id: WheelStyleId
  label: string
  hint: string
  /** Bibliothèque d'où vient le style (rien : fait pour la Réserve). */
  library?: string
}[] = [
  { id: 'fan', label: 'Éventail', hint: 'Les bulles s’ouvrent à côté du pouce, rien ne se cache dessous.' },
  {
    id: 'glass',
    label: 'Éventail en verre',
    hint: 'Le même éventail, en bulles de verre teinté qui laissent voir la photo.',
  },
  {
    id: 'ring',
    label: 'Anneau',
    hint: 'Les bulles font tout le tour du doigt, comme une roue de jeu vidéo.',
  },
  {
    id: 'pie',
    label: 'Pie Menu',
    hint: 'Un anneau de pastilles et un repère qui suit le doigt ; toute la part de l’écran compte.',
    library: 'Pie Menu (João P. Marques)',
  },
  {
    id: 'ray-slices',
    label: 'Parts de tarte',
    hint: 'Un disque découpé en parts ; un dossier ouvre un anneau autour du premier.',
    library: 'ray-menu',
  },
  {
    id: 'ray-bubbles',
    label: 'Bulles givrées',
    hint: 'Des bulles en verre dépoli tout autour du doigt ; un dossier ouvre ses bulles autour de lui.',
    library: 'ray-menu',
  },
]

export const DEFAULT_WHEEL_STYLE: WheelStyleId = 'fan'

export function isWheelStyle(value: unknown): value is WheelStyleId {
  return WHEEL_STYLES.some((style) => style.id === value)
}

/**
 * L'anneau : les cases font tout le tour du doigt, la première en haut, dans le sens des
 * aiguilles d'une montre. Le cercle grandit avec le nombre de cases pour qu'elles ne se
 * touchent pas.
 */
export function ringLayout(count: number): Offset[] {
  if (count === 0) return []
  const spacing = FAN_ITEM + 14
  const radius = Math.max(FAN_RADIUS - 10, Math.ceil((spacing * count) / (2 * Math.PI)))
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count
    return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius) }
  })
}

/** Toutes les cases d'un niveau, sans pages (« Plus… ») : ray-menu sait en montrer plus de 8. */
export function allWheelItems(source: WheelSource, path: string[]): WheelItem[] {
  const items: WheelItem[] = []
  // Les pages tournent en boucle : on s'arrête quand « Plus… » ramène à la première.
  let page = 0
  do {
    const chunk = wheelItems(source, path, page)
    const last = chunk.at(-1)
    if (last?.kind !== 'more') return [...items, ...chunk]
    items.push(...chunk.slice(0, -1))
    page = last.page
  } while (page !== 0 && items.length < 500)
  return items
}

/** Une case de ray-menu (son format), avec la case de la roue qu'elle représente. */
export type RayNode = { id: string; label: string; icon: string; children?: RayNode[] }

/** La clé d'une case, unique dans tout l'arbre (chemin + case). */
export function itemKey(path: string[], item: WheelItem): string {
  const own =
    item.kind === 'subject'
      ? `subject:${item.subject.id}`
      : item.kind === 'quick'
        ? `quick:${item.tag.id}`
        : 'id' in item
          ? `${item.kind}:${item.id}`
          : item.kind
  return [...path, own].join('/')
}

/**
 * L'arbre entier de la roue pour ray-menu (qui gère lui-même les sous-menus), et de quoi
 * retrouver la case choisie. Les dossiers vides (« Détails ») restent des cases à choisir.
 */
export function rayTree(
  source: WheelSource,
  labelOf: (item: WheelItem) => string,
  emojiOf: (item: WheelItem) => string,
): { nodes: RayNode[]; byId: Map<string, WheelItem>; iconOf: Map<string, string> } {
  const byId = new Map<string, WheelItem>()
  /** L'icône de chaque nom (en parts, ray-menu n'affiche que les noms). */
  const iconOf = new Map<string, string>()
  const build = (path: string[], depth: number): RayNode[] =>
    allWheelItems(source, path).map((item) => {
      const id = itemKey(path, item)
      byId.set(id, item)
      const node: RayNode = { id, label: labelOf(item), icon: emojiOf(item) }
      if (!iconOf.has(node.label)) iconOf.set(node.label, node.icon)
      if (opensSubWheel(item) && 'id' in item && depth < 4) {
        const children = build([...path, item.id], depth + 1)
        if (children.length > 0) node.children = children
      }
      return node
    })
  return { nodes: build([], 0), byId, iconOf }
}
