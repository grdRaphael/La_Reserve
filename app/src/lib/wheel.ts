import type { TagDto } from '../../shared/api'
import { CATEGORIES, type CategoryId, SUBJECTS } from '../../shared/catalog'
import type { SubjectOption } from './subjectSuggestions'

/** Une étiquette perso (défaut, ambiance, libre) proposée dans la roue. */
export type QuickTagOption = Pick<TagDto, 'id' | 'label' | 'emoji' | 'color' | 'kind'>

/**
 * La roue des sujets (ticket n°30), sur l'idée des roues d'armes des jeux vidéo et des
 * « marking menus » : catégorie, puis (pour les animaux) famille, puis sujet. Chaque roue a
 * au plus 8 cases, et chaque sujet garde toujours la même place : avec l'habitude, le
 * geste devient un réflexe (Kurtenbach et Buxton : 3,5 fois plus rapide qu'un menu).
 */

export type WheelItem =
  | { kind: 'category'; id: CategoryId; label: string; emoji: string; color: string; hasSubjects: boolean }
  | { kind: 'group'; id: string; label: string; emoji: string; color: string }
  | { kind: 'subject'; subject: SubjectOption }
  | { kind: 'more'; page: number }
  | { kind: 'search' }
  | { kind: 'back' }
  | { kind: 'close' }
  /** Le dossier des étiquettes perso (retour du 04/12 : elles quittent le haut de l'écran). */
  | { kind: 'tags'; id: 'tags'; label: string; emoji: string; color: string }
  | { kind: 'quick'; tag: QuickTagOption }
  | { kind: 'create' }

/** Au-delà, une roue devient difficile à viser. */
export const WHEEL_MAX = 8

/** Familles d'animaux : 23 animaux ne tiendraient pas sur une seule roue. */
export const ANIMAL_GROUPS: readonly {
  id: string
  label: string
  emoji: string
  color: string
  members: string[]
}[] = [
  {
    id: 'big-five',
    label: 'Big Five',
    emoji: '🦁',
    color: '#F2A93B',
    members: ['lion', 'leopard', 'elephant', 'buffle', 'rhinoceros'],
  },
  {
    id: 'predateurs',
    label: 'Prédateurs',
    emoji: '🐆',
    color: '#D9822B',
    members: ['guepard', 'hyene', 'lycaon', 'crocodile'],
  },
  {
    id: 'herbivores',
    label: 'Herbivores',
    emoji: '🦒',
    color: '#E76F51',
    members: ['girafe', 'zebre', 'hippopotame', 'gnou', 'antilope', 'phacochere', 'nyala'],
  },
  {
    id: 'oiseaux',
    label: 'Oiseaux',
    emoji: '🦩',
    color: '#FF8FAB',
    members: ['autruche', 'flamant', 'rapace', 'oiseau'],
  },
  {
    id: 'autres-animaux',
    label: 'Autres',
    emoji: '🐒',
    color: '#8B5E3C',
    members: ['singe', 'suricate', 'domestique'],
  },
]

/**
 * Catégories proposées dans la roue (retour du 03/12) : les principales seulement.
 * « Détails et objets » et « Autre » restent possibles quand on garde une photo sans sujet.
 */
export const WHEEL_CATEGORIES: readonly string[] = ['animals', 'landscapes', 'humans', 'life']

const CATEGORIES_WITH_SUBJECTS = new Set<string>(SUBJECTS.map((subject) => subject.category))

/** Une liste trop longue pour une roue : 7 cases et « Plus… », page par page. */
function paginate(items: WheelItem[], page: number): WheelItem[] {
  if (items.length <= WHEEL_MAX) return items
  const perPage = WHEEL_MAX - 1
  const pages = Math.ceil(items.length / perPage)
  const start = (page % pages) * perPage
  return [...items.slice(start, start + perPage), { kind: 'more', page: (page + 1) % pages }]
}

/**
 * Les cases de la roue au niveau `path` : [] = les catégories, ['animals'] = les familles,
 * ['animals', 'big-five'] = les animaux de la famille. Un sujet créé pendant le tri va
 * dans la famille « Autres » ; « page » sert aux listes de plus de 8 cases.
 */
export function wheelItems(
  path: string[],
  subjects: SubjectOption[],
  page = 0,
  quickTags: QuickTagOption[] = [],
): WheelItem[] {
  const [categoryId, groupId] = path
  if (categoryId === 'tags') {
    // Les étiquettes perso, les plus utilisées d'abord, et de quoi en créer une.
    return paginate(
      [...quickTags.map((tag): WheelItem => ({ kind: 'quick', tag })), { kind: 'create' }],
      page,
    )
  }
  if (!categoryId) {
    return [
      ...CATEGORIES.filter((category) => WHEEL_CATEGORIES.includes(category.id)).map(
        (category): WheelItem => ({
          kind: 'category',
          id: category.id,
          label: category.label,
          emoji: category.emoji,
          color: category.color,
          hasSubjects:
            CATEGORIES_WITH_SUBJECTS.has(category.id) || subjects.some((s) => s.category === category.id),
        }),
      ),
      { kind: 'tags', id: 'tags', label: 'Étiquettes', emoji: '🏷️', color: '#9D7BD8' },
      { kind: 'search' },
    ]
  }
  const inCategory = subjects
    .filter((subject) => subject.category === categoryId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  if (categoryId === 'animals' && !groupId) {
    return ANIMAL_GROUPS.map((group) => ({ kind: 'group', ...group }))
  }
  if (categoryId === 'animals' && groupId) {
    const known = new Set(ANIMAL_GROUPS.flatMap((group) => group.members))
    const group = ANIMAL_GROUPS.find((item) => item.id === groupId)
    const members = inCategory.filter((subject) =>
      group?.id === 'autres-animaux'
        ? group.members.includes(subject.id) || !known.has(subject.id)
        : (group?.members.includes(subject.id) ?? false),
    )
    // Toujours le même ordre que la famille : chaque animal garde sa place sur la roue.
    const order = group?.members ?? []
    members.sort((a, b) => indexOrEnd(order, a.id) - indexOrEnd(order, b.id))
    return paginate(
      members.map((subject) => ({ kind: 'subject', subject })),
      page,
    )
  }
  return paginate(
    inCategory.map((subject) => ({ kind: 'subject', subject })),
    page,
  )
}

function indexOrEnd(list: string[], id: string): number {
  const index = list.indexOf(id)
  return index === -1 ? list.length : index
}

/** Étiquette d'une case (pour le centre de la roue et les lecteurs d'écran). */
export function wheelLabel(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.label
  if (item.kind === 'more') return 'Plus…'
  if (item.kind === 'search') return 'Chercher'
  if (item.kind === 'back') return 'Retour'
  if (item.kind === 'close') return 'Fermer'
  if (item.kind === 'quick') return item.tag.label
  if (item.kind === 'create') return 'Nouvelle'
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
export function fanItems(
  path: string[],
  subjects: SubjectOption[],
  page = 0,
  quickTags: QuickTagOption[] = [],
): WheelItem[] {
  const items = wheelItems(path, subjects, page, quickTags)
  return [...(path.length > 0 ? [{ kind: 'back' } as const] : []), ...items, { kind: 'close' }]
}

/** Retour et Fermer : ils n'agissent qu'au toucher ou au doigt relâché, jamais en passant dessus. */
export function isControl(item: WheelItem): boolean {
  return item.kind === 'back' || item.kind === 'close'
}

/** Diamètre d'une case (px) et écart minimal entre deux cases. */
export const FAN_ITEM = 54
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

export function fanLayout(count: number, side: FanSide): Offset[] {
  if (count === 0) return []
  const spacing = FAN_ITEM + FAN_GAP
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
 * Où poser l'éventail pour qu'il tienne entièrement dans la zone (on garde le doigt comme
 * point de départ ; si l'éventail déborde, il glisse juste assez pour rester visible).
 */
export function fitAnchor(
  anchor: Offset,
  positions: Offset[],
  box: { width: number; height: number },
): Offset {
  // La case et son nom courbé autour d'elle doivent tenir dans la zone.
  const margin = FAN_ITEM / 2 + 22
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
