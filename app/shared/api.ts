/**
 * Contrat entre l'app et l'API : formes des requêtes (validées avec Zod côté serveur)
 * et des réponses. L'app n'importe que les types (`import type`), donc Zod ne pèse
 * rien dans l'app installée sur le téléphone.
 */
import { z } from 'zod'
import { CATEGORY_IDS } from './catalog'
import { type SuggestionSource, TAG_KINDS, type TagKind, USAGES, type Usage } from './constants'

// ── Photos à trier ──────────────────────────────────────────────────────────

export const nextPhotosQuery = z.object({
  /** Nombre de photos voulues (5 par défaut, 50 au plus). */
  limit: z.coerce.number().int().min(1).max(50).default(5),
  /** Rang de la dernière photo déjà reçue : on renvoie les suivantes. */
  after: z.coerce.number().int().optional(),
})

export type PhotoSuggestionDto = { tagId: string; source: SuggestionSource; score: number | null }

export type PhotoCard = {
  id: string
  rank: number
  folder: string
  takenAt: string | null
  width: number
  height: number
  /** Rafale dont fait partie la photo (pour ne jamais en montrer deux à la suite). */
  burstId: string | null
  /**
   * Photos de la rafale encore à trier, celle-ci comprise (ticket n°34) : à partir de 2, le
   * bouton « Comparer avec » apparaît. Absent hors de la file du tri.
   */
  burstSize?: number
  /** Liens signés, valables au moins 24 h. */
  thumbUrl: string
  displayUrl: string
  suggestions: PhotoSuggestionDto[]
  /** Sujets reconnus par l'IA (ticket n°43) ; null tant que la photo n'est pas analysée. */
  ai?: AiSuggestions | null
}

export type NextPhotosResponse = {
  photos: PhotoCard[]
  /** Photos encore à trier, y compris celles de la réponse. */
  remaining: number
  /** État de l'offre gratuite Workers AI ; null si l'IA n'est pas branchée. */
  aiQuota?: AiQuota | null
}

/** Les photos d'une rafale encore à trier (ticket n°34), dans l'ordre de prise de vue. */
export type BurstPhotosResponse = { photos: PhotoCard[] }

/** Mode test (demande du 12/12) : une rafale à essayer, avec son nombre de photos. */
export type TestBurst = {
  burstId: string
  count: number
  folder: string
  takenAt: string | null
  thumbUrl: string
}
export type TestBurstsResponse = { bursts: TestBurst[] }

// ── Suggestions IA (ticket n°43) ───────────────────────────────────────────────

export type AiSuggestions = {
  /** Les sujets les plus probables, du plus au moins sûr (confiance entre 0 et 1). */
  suggestions: { tagId: string; score: number }[]
  /** Le sujet dont l'IA est assez sûre pour le poser d'office (mode automatique), sinon null. */
  confident: string | null
}

export type AiQuota = {
  /** « paused » : l'offre gratuite du jour est épuisée, l'IA reprend à `resetsAt`. */
  state: 'ok' | 'paused'
  resetsAt: string
}

export const analyzePhotosBody = z.object({ photoIds: z.array(z.string().min(1)).min(1).max(8) })

export type AnalyzePhotosResponse = {
  /** Les photos analysées (ou déjà analysées), par identifiant. */
  results: Record<string, AiSuggestions>
  quota: AiQuota
}

// ── Tags ────────────────────────────────────────────────────────────────────

export type TagDto = {
  id: string
  kind: TagKind
  category: string | null
  label: string
  color: string | null
  emoji: string | null
  isCustom: boolean
  sortOrder: number
  hidden: boolean
  /** Nombre de photos qui portent ce tag. */
  photoCount: number
}

export type TagsResponse = { tags: TagDto[] }

export const createTagBody = z.object({
  label: z.string().trim().min(1).max(40),
  kind: z.enum(TAG_KINDS).default('free'),
  category: z.enum(CATEGORY_IDS).nullable().default(null),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .nullable()
    .default(null),
  emoji: z.string().max(16).nullable().default(null),
})
export type CreateTagBody = z.input<typeof createTagBody>

/** Modifier un tag (écran « Mes tags ») : renommer, changer son type, sa couleur, le masquer. */
export const updateTagBody = z
  .object({
    label: z.string().trim().min(1).max(40),
    kind: z.enum(TAG_KINDS),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    emoji: z.string().max(16).nullable(),
    hidden: z.boolean(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Rien à modifier')
export type UpdateTagBody = z.input<typeof updateTagBody>

/** Fusionner un tag dans un autre (« Grillage » → « Barrière ») : ses photos passent à l'autre. */
export const mergeTagBody = z.object({ into: z.string().min(1) })

// ── Gestes du tri (journal) ─────────────────────────────────────────────────

const eventBase = {
  /** UUID créé par l'app au moment du geste : un geste renvoyé deux fois compte une fois. */
  id: z.uuid(),
  photoId: z.string().min(1).max(64),
  /** Heure du geste sur le téléphone (ms depuis 1970). */
  createdAt: z.number().int().positive(),
}

export const sortEvent = z.discriminatedUnion('type', [
  /** Étape 1 : la catégorie (une seule par photo). */
  z.object({ ...eventBase, type: z.literal('photo.categorize'), category: z.enum(CATEGORY_IDS) }),
  /** Étape 2 et tags rapides : poser ou retirer un tag. */
  z.object({
    ...eventBase,
    type: z.literal('photo.tag'),
    tagId: z.string().min(1),
    /** Choisi parmi les 4-5 suggestions, ou par la recherche « Autre… » (mesure du ticket n°18). */
    via: z.enum(['suggestion', 'search', 'ai']).optional(),
  }),
  z.object({ ...eventBase, type: z.literal('photo.untag'), tagId: z.string().min(1) }),
  /** Étape 3 : coup de cœur (1 Nulle → 4 Waouh) et netteté (1 Floue → 3 Nette). */
  z.object({
    ...eventBase,
    type: z.literal('photo.rate'),
    love: z.number().int().min(1).max(4).nullable().optional(),
    sharpness: z.number().int().min(1).max(3).nullable().optional(),
  }),
  /** Usages Expo, Insta, Archive : proposés par les règles, ou choisis à la main (forced). */
  z.object({
    ...eventBase,
    type: z.literal('photo.usage'),
    usage: z.enum(USAGES),
    enabled: z.boolean(),
    forced: z.boolean().default(true),
  }),
  /** Photo terminée : elle quitte la file du tri. */
  z.object({ ...eventBase, type: z.literal('photo.complete') }),
  /** Annuler (ticket n°22) : la photo redevient « à trier », sans catégorie, tags ni usages. */
  z.object({ ...eventBase, type: z.literal('photo.reset') }),
  /** Rejet rapide (corbeille réversible) et sortie de la corbeille. */
  z.object({ ...eventBase, type: z.literal('photo.reject') }),
  z.object({ ...eventBase, type: z.literal('photo.restore') }),
])
export type SortEvent = z.infer<typeof sortEvent>
export type SortEventType = SortEvent['type']

export const eventsBody = z.object({ events: z.array(sortEvent).min(1).max(100) })
export type EventsBody = z.infer<typeof eventsBody>

export type EventResult = {
  id: string
  /** applied = enregistré ; duplicate = déjà reçu ; rejected = refusé (photo ou tag inconnu…). */
  status: 'applied' | 'duplicate' | 'rejected'
  error?: string
}

// ── Progression ─────────────────────────────────────────────────────────────

export type SubjectProgress = {
  tagId: string
  /** Photos gardées avec ce sujet. */
  count: number
  /** Dernier palier atteint : 1 = 10 photos, 2 = 20 photos… */
  level: number
}

/** Un palier franchi : celui d'un sujet (10 lions) ou le palier global (50 photos triées). */
export type Milestone =
  | { kind: 'subject'; tagId: string; level: number; tokens: number }
  | { kind: 'global'; level: number; photos: number; tokens: number }

export type EventsResponse = {
  results: EventResult[]
  /** Paliers franchis grâce à ces gestes : de quoi lancer la grande célébration. */
  milestones: Milestone[]
  progress: SubjectProgress[]
  tokens: number
  /** Photos triées en tout (hors écartées), pour la jauge du palier global. */
  sortedCount: number
}

/** Photos écartées (corbeille, ticket n°24), des plus récemment écartées aux plus anciennes. */
export type RejectedPhotosResponse = {
  photos: PhotoCard[]
  total: number
  /** À renvoyer en `before` pour la page suivante (vide s'il n'y en a plus). */
  nextBefore: number | null
}

export const rejectedPhotosQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(60),
  /** Date (ms) de rejet de la dernière photo reçue : on renvoie les plus anciennes. */
  before: z.coerce.number().int().optional(),
})

export type ProgressResponse = {
  total: number
  toSort: number
  sorted: number
  rejected: number
  tokens: number
  subjects: SubjectProgress[]
}

// ── Galerie des photos triées (ticket « Galerie », direction D) ─────────────

/** Façons de ranger les photos en dossiers : sujet, sortie, tag, usage, coup de cœur. */
export const LIBRARY_GROUPS = ['subject', 'outing', 'tag', 'usage', 'love'] as const
export type LibraryGroup = (typeof LIBRARY_GROUPS)[number]

/** Le dossier des photos gardées dont rien ne dit ce qu'on y voit, parmi les sujets (22/12). */
export const UNTAGGED_KEY = 'sans-tag'

/** Filtres rapides d'un dossier (puces), cumulables. */
export const LIBRARY_CHIPS = ['wow', 'expo', 'insta', 'sharp'] as const
export type LibraryChip = (typeof LIBRARY_CHIPS)[number]

/** Un dossier de la galerie : une carte de la pile. */
export type LibraryFolder = {
  group: LibraryGroup
  /** Identifiant du tag, nom du dossier d'origine, usage (« expo ») ou coup de cœur (« 4 »). */
  key: string
  label: string
  color: string | null
  emoji: string | null
  /** Photos gardées du dossier, et combien sont des « Waouh ». */
  count: number
  wow: number
  /** Palier atteint (sujets seulement). */
  level: number | null
  /** Première prise de vue du dossier (sorties). */
  takenAt: string | null
  /** Jusqu'à trois vignettes : les plus aimées, puis les plus nettes. */
  covers: string[]
}

export type LibraryOverviewResponse = {
  sorted: number
  rejected: number
  folders: LibraryFolder[]
}

export const libraryPhotosQuery = z.object({
  status: z.enum(['sorted', 'rejected']).default('sorted'),
  group: z.enum(LIBRARY_GROUPS).optional(),
  key: z.string().min(1).max(256).optional(),
  /** Puces actives, séparées par des virgules (« wow,expo »). */
  chips: z
    .string()
    .max(64)
    .optional()
    .transform((value) =>
      (value ?? '')
        .split(',')
        .filter((chip): chip is LibraryChip => (LIBRARY_CHIPS as readonly string[]).includes(chip)),
    ),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(120),
})

/** Une photo de la galerie : la carte du tri, avec ce que le tri lui a donné. */
export type LibraryPhoto = PhotoCard & {
  category: string | null
  love: number | null
  sharpness: number | null
  tagIds: string[]
  usages: Usage[]
  sortedAt: number | null
}

export type LibraryPhotosResponse = {
  photos: LibraryPhoto[]
  /** Photos qui correspondent au dossier et aux puces. */
  total: number
  nextOffset: number | null
  /** Pour chaque puce, combien de photos du dossier (sans les autres puces) elle garderait. */
  counts: { all: number } & Record<LibraryChip, number>
}

// ── Import (script sur l'ordinateur) ────────────────────────────────────────

export const importPhoto = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9-]{8,64}$/)
    .describe('Identifiant stable calculé à partir du chemin d’origine'),
  sourcePath: z.string().min(1).max(512),
  sourceFormat: z.enum(['CR3+JPG', 'CR3', 'JPG']),
  sourceSize: z.number().int().positive().nullable().default(null),
  folder: z.string().min(1).max(256),
  takenAt: z.string().max(32).nullable().default(null),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  latitude: z.number().min(-90).max(90).nullable().default(null),
  longitude: z.number().min(-180).max(180).nullable().default(null),
  thumbKey: z.string().regex(/^thumb\//),
  displayKey: z.string().regex(/^display\//),
  hdKey: z.string().regex(/^hd\//).nullable().default(null),
  sharpnessScore: z.number().nullable().default(null),
  visualHash: z.string().max(64).nullable().default(null),
  burstId: z.string().max(64).nullable().default(null),
})
export type ImportPhoto = z.input<typeof importPhoto>

export const importPhotosBody = z.object({ photos: z.array(importPhoto).min(1).max(100) })

export type ImportPhotosResponse = { created: number; updated: number }
/** Nombre de photos qui font partie d'une rafale ou d'une série. */
export type ImportRegroupResponse = { grouped: number }

export type ImportKnownResponse = { photos: { id: string; sourcePath: string; hasHd: boolean }[] }
