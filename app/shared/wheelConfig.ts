import { z } from 'zod'
import { CATEGORIES, CATEGORY_IDS, type CategoryId, SUBJECTS } from './catalog'

/**
 * La roue paramétrable (ticket n°30, « Réglages de la roue », demande du 05/12) : un arbre
 * de cases que l'on range comme on veut. Un dossier ouvre une roue plus précise ; une
 * feuille pose un sujet ou une étiquette perso, ouvre toutes les étiquettes, ou la
 * recherche. L'ordre des cases donne leur place sur l'éventail.
 */
export type WheelNode =
  | WheelFolder
  | { type: 'subject'; id: string }
  | { type: 'tag'; id: string }
  /** Toutes les étiquettes perso, les plus utilisées d'abord, et de quoi en créer une. */
  | { type: 'tags' }
  | { type: 'search' }

export type WheelFolder = {
  type: 'folder'
  id: string
  label: string
  emoji: string
  color: string
  /** Dossier d'une catégorie : la choisir quand il est vide (ex. « Détails »), et la donner aux photos. */
  category?: CategoryId
  /** Les nouveaux sujets de cette catégorie (créés pendant le tri) arrivent ici. */
  collects?: CategoryId
  children: WheelNode[]
}

export type WheelConfig = {
  version: 1
  root: WheelNode[]
  /** Sujets retirés de la roue : ils ne reviennent pas seuls (on les retrouve avec Chercher). */
  hidden: string[]
  /** Dossiers retirés de la roue, gardés avec leur contenu pour pouvoir les remettre (retour du 07/12). */
  shelf?: WheelFolder[]
}

/** Identifiant réservé au dossier des étiquettes perso. */
export const TAGS_PATH = 'tags'
/**
 * Nom affiché du dossier des tags perso. Depuis le retour du 07/12, l'app n'a que deux mots :
 * un « tag » se colle sur une photo (lion, savane, barrière), un « dossier » range des tags.
 */
export const CUSTOM_LABEL = 'Mes tags'
/** Au-delà, l'arbre devient une usine à gaz (et le fichier grossit pour rien). */
export const WHEEL_MAX_DEPTH = 4
export const WHEEL_MAX_NODES = 400

const folderId = z
  .string()
  .regex(/^[a-z0-9-]{1,40}$/)
  .refine((id) => id !== TAGS_PATH, 'Identifiant réservé')
const tagId = z.string().min(1).max(80)

const nodeSchema: z.ZodType<WheelNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({
      type: z.literal('folder'),
      id: folderId,
      label: z.string().trim().min(1).max(30),
      emoji: z.string().max(16),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      category: z.enum(CATEGORY_IDS).optional(),
      collects: z.enum(CATEGORY_IDS).optional(),
      children: z.array(nodeSchema).max(80),
    }),
    z.object({ type: z.literal('subject'), id: tagId }),
    z.object({ type: z.literal('tag'), id: tagId }),
    z.object({ type: z.literal('tags') }),
    z.object({ type: z.literal('search') }),
  ]),
)

/** Parcourt toutes les cases de l'arbre, avec leur profondeur (0 = la roue de départ). */
export function walkWheel(nodes: WheelNode[], visit: (node: WheelNode, depth: number) => void, depth = 0) {
  for (const node of nodes) {
    visit(node, depth)
    if (node.type === 'folder') walkWheel(node.children, visit, depth + 1)
  }
}

export const wheelConfigSchema = z
  .object({
    version: z.literal(1),
    root: z.array(nodeSchema).max(80),
    hidden: z.array(tagId).max(500),
    shelf: z
      .array(nodeSchema.refine((node): node is WheelFolder => node.type === 'folder'))
      .max(80)
      .optional() as z.ZodType<WheelFolder[] | undefined>,
  })
  .superRefine((config, ctx) => {
    const seen = new Set<string>()
    /** Un tag peut être dans plusieurs dossiers (retour du 07/12), mais une seule fois dans chacun. */
    const checkTags = (nodes: WheelNode[]) => {
      const here = new Set<string>()
      for (const node of nodes) {
        if (node.type === 'folder') checkTags(node.children)
        if (node.type !== 'subject' && node.type !== 'tag') continue
        const key = `${node.type}:${node.id}`
        if (here.has(key)) ctx.addIssue({ code: 'custom', message: `Case en double : ${key}` })
        here.add(key)
      }
    }
    checkTags(config.root)
    let count = 0
    let deepest = 0
    walkWheel(config.root, (node, depth) => {
      count += 1
      deepest = Math.max(deepest, depth)
      if (node.type === 'subject' || node.type === 'tag') return
      // Les dossiers, « Mes tags » et « Chercher » n'existent qu'une fois.
      const key = node.type === 'folder' ? `folder:${node.id}` : node.type
      if (seen.has(key)) ctx.addIssue({ code: 'custom', message: `Case en double : ${key}` })
      seen.add(key)
    })
    walkWheel(config.shelf ?? [], (node) => {
      count += 1
      // Un dossier gardé de côté n'est plus sur la roue : son identifiant reste unique.
      if (node.type !== 'folder') return
      const key = `folder:${node.id}`
      if (seen.has(key)) ctx.addIssue({ code: 'custom', message: `Case en double : ${key}` })
      seen.add(key)
    })
    if (count > WHEEL_MAX_NODES) ctx.addIssue({ code: 'custom', message: 'Trop de cases' })
    if (deepest >= WHEEL_MAX_DEPTH) ctx.addIssue({ code: 'custom', message: 'Trop de niveaux' })
  })

export const saveWheelBody = z.object({ config: wheelConfigSchema })

export type WheelConfigResponse = {
  config: WheelConfig
  /** false : la roue de départ (jamais modifiée). */
  custom: boolean
}

/** Familles d'animaux de la roue de départ : 23 animaux ne tiendraient pas sur une seule roue. */
const ANIMAL_GROUPS: readonly {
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

/** Catégories de la roue de départ (retour du 03/12) : les principales seulement. */
const START_CATEGORIES: readonly CategoryId[] = ['animals', 'landscapes', 'humans', 'life']

/**
 * La roue de départ, celle d'avant les réglages : Animaux (en familles), Paysages, Humains,
 * Scènes de vie, Étiquettes et Chercher.
 */
export function defaultWheelConfig(): WheelConfig {
  const subjectsOf = (category: CategoryId): WheelNode[] =>
    SUBJECTS.filter((subject) => subject.category === category).map((subject) => ({
      type: 'subject',
      id: subject.id,
    }))
  const folders = CATEGORIES.filter((category) => START_CATEGORIES.includes(category.id)).map(
    (category): WheelFolder => ({
      type: 'folder',
      id: category.id,
      label: category.label,
      emoji: category.emoji,
      color: category.color,
      category: category.id,
      ...(category.id !== 'animals' && { collects: category.id }),
      children:
        category.id === 'animals'
          ? ANIMAL_GROUPS.map(
              (group): WheelFolder => ({
                type: 'folder',
                id: group.id,
                label: group.label,
                emoji: group.emoji,
                color: group.color,
                ...(group.id === 'autres-animaux' && { collects: 'animals' as const }),
                children: group.members.map((id) => ({ type: 'subject', id })),
              }),
            )
          : subjectsOf(category.id),
    }),
  )
  return { version: 1, root: [...folders, { type: 'tags' }, { type: 'search' }], hidden: [] }
}
