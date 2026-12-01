import { CATEGORIES, type CategoryId, SUBJECTS } from '../../shared/catalog'
import type { SubjectOption } from './subjectSuggestions'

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
export function wheelItems(path: string[], subjects: SubjectOption[], page = 0): WheelItem[] {
  const [categoryId, groupId] = path
  if (!categoryId) {
    return [
      ...CATEGORIES.map(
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

/** Rayon de la roue (px) : distance du centre aux cases. */
export const WHEEL_RADIUS = 104
/** Zone morte au centre : le doigt n'y vise encore rien. */
export const WHEEL_DEAD_ZONE = 34

/** Position d'une case : la première en haut, puis dans le sens des aiguilles d'une montre. */
export function wheelPosition(index: number, count: number, radius = WHEEL_RADIUS): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

/** Quelle case vise le doigt, d'après sa direction depuis le centre ? */
export function wheelIndexAt(
  dx: number,
  dy: number,
  count: number,
  deadZone = WHEEL_DEAD_ZONE,
): number | null {
  if (count === 0 || Math.hypot(dx, dy) < deadZone) return null
  const angle = Math.atan2(dy, dx) + Math.PI / 2
  const turn = (angle / (2 * Math.PI) + 1) % 1
  return Math.round(turn * count) % count
}

/** Étiquette d'une case (pour le centre de la roue et les lecteurs d'écran). */
export function wheelLabel(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.label
  if (item.kind === 'more') return 'Plus…'
  if (item.kind === 'search') return 'Chercher'
  return item.label
}

export function wheelEmoji(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.emoji ?? '🏷️'
  if (item.kind === 'more') return '➕'
  if (item.kind === 'search') return '🔎'
  return item.emoji
}

export function wheelColor(item: WheelItem): string {
  if (item.kind === 'subject') return item.subject.color ?? '#8D99AE'
  if (item.kind === 'category' || item.kind === 'group') return item.color
  return '#8D99AE'
}

/** Une case qui ouvre une roue plus précise, au lieu de poser quelque chose. */
export function opensSubWheel(item: WheelItem): boolean {
  return item.kind === 'group' || item.kind === 'more' || (item.kind === 'category' && item.hasSubjects)
}
