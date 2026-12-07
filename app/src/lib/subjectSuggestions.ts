import type { TagDto } from '../../shared/api'
import { SUBJECTS } from '../../shared/catalog'

/** Un sujet proposable : un tag de type « sujet ». */
export type SubjectOption = Pick<TagDto, 'id' | 'label' | 'emoji' | 'color' | 'category' | 'sortOrder'> & {
  /** Créé dans l'app (et non fourni avec elle) : on peut le supprimer. */
  isCustom?: boolean
}

export type SuggestionContext = {
  /** Catégorie déjà connue, ou null : on propose alors des sujets de toutes les catégories. */
  category: string | null
  /** Tous les sujets connus (liste de départ et sujets créés pendant le tri). */
  subjects: SubjectOption[]
  /** Sujets cités dans le nom du dossier de la photo. */
  fromFolder: string[]
  /** Sujets déjà choisis pour une autre photo de la même rafale. */
  fromBurst: string[]
  /** Sujets choisis récemment, du plus récent au plus ancien. */
  recent: string[]
  /** Sujets reconnus par l'IA sur la photo, du plus au moins probable (ticket n°43). */
  fromAi?: string[]
  /** Le sujet dont l'IA est sûre (sa carte brille) : il passe en premier, devant le dossier. */
  aiLeader?: string | null
  /** Nombre de photos déjà triées par sujet. */
  counts: Record<string, number>
  limit?: number
}

/**
 * Les 4-5 sujets les plus probables pour la photo (dans sa catégorie si elle est connue) :
 * d'abord ceux du nom du dossier, puis celui de la rafale, puis les plus récents et
 * les plus fréquents, puis l'ordre de la liste. Ce que l'IA a reconnu (ticket n°43) passe
 * juste après le dossier : devant la rafale pour le premier, puis de moins en moins. Quand
 * l'IA est sûre d'elle, sa carte passe en premier, même devant le dossier (retour du 07/12).
 */
export function suggestSubjects(context: SuggestionContext): SubjectOption[] {
  const limit = context.limit ?? 5
  const score = (subject: SubjectOption): number => {
    let total = 0
    if (subject.id === context.aiLeader) total += 20_000
    if (context.fromFolder.includes(subject.id)) total += 10_000
    const aiIndex = context.fromAi?.indexOf(subject.id) ?? -1
    if (aiIndex !== -1) total += 7_000 - aiIndex * 1_500
    if (context.fromBurst.includes(subject.id)) total += 5_000
    const recentIndex = context.recent.indexOf(subject.id)
    if (recentIndex !== -1) total += 1_000 - recentIndex * 50
    total += Math.min(context.counts[subject.id] ?? 0, 900)
    return total
  }
  return context.subjects
    .filter((subject) => context.category === null || subject.category === context.category)
    .map((subject) => ({ subject, score: score(subject) }))
    .sort((a, b) => b.score - a.score || a.subject.sortOrder - b.subject.sortOrder)
    .slice(0, limit)
    .map(({ subject }) => subject)
}

/** Texte sans accents ni majuscules, pour chercher « zebre » et trouver « Zèbre ». */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

const ALIASES = new Map(SUBJECTS.map((subject) => [subject.id, subject.aliases ?? []]))

/** Recherche « Autre… » : par nom ou par mot du dossier (« baboon » trouve Singe / babouin). */
export function searchSubjects(subjects: SubjectOption[], query: string): SubjectOption[] {
  const wanted = normalize(query)
  if (!wanted) return subjects
  return subjects.filter((subject) =>
    [subject.label, ...(ALIASES.get(subject.id) ?? [])].some((name) => normalize(name).includes(wanted)),
  )
}
