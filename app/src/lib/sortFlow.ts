import type { SortEvent } from '../../shared/api'
import { CATEGORY_IDS, type CategoryId } from '../../shared/catalog'
import type { TagKind, Usage } from '../../shared/constants'
import { resolveUsages, suggestUsages } from '../../shared/usageRules'

/** Un geste du tri, sans son identifiant ni son heure (ajoutés à l'enregistrement). */
export type Gesture = SortEvent extends infer E
  ? E extends SortEvent
    ? Omit<E, 'id' | 'createdAt'>
    : never
  : never

/** Coup de cœur : 4 Waouh, 3 Belle, 2 Bof, 1 Nulle. */
export const LOVE_LEVELS = [
  { value: 4, emoji: '😍', label: 'Waouh' },
  { value: 3, emoji: '🙂', label: 'Belle' },
  { value: 2, emoji: '😐', label: 'Bof' },
  { value: 1, emoji: '👎', label: 'Nulle' },
] as const

/**
 * Netteté jugée à l'œil avec la bague de mise au point (ticket n°61) : 3 Nette, 2 Flou joli
 * (flou mais beau : reste possible pour Insta), 1 Flou raté.
 */
export const SHARPNESS_LEVELS = [
  { value: 3, label: 'Nette' },
  { value: 2, label: 'Flou joli' },
  { value: 1, label: 'Flou raté' },
] as const

/** Un sujet choisi, et comment : parmi les suggestions ou par la recherche. */
export type ChosenSubject = {
  id: string
  /** « ai » : posé tout seul par l'IA (mode automatique, ticket n°43). */
  via: 'suggestion' | 'search' | 'ai'
  /** Où l'autocollant est collé sur la photo, en % (affichage seulement, ticket n°30). */
  at?: { x: number; y: number }
}

/** Ce qui a été décidé jusqu'ici pour la photo affichée. */
export type Draft = {
  photoId: string
  category: CategoryId | null
  subjects: ChosenSubject[]
  love: number | null
  sharpness: number | null
  /** Dimensions de l'original : les règles d'usage en ont besoin (impression A3, Insta). */
  width: number
  height: number
  /** Usages changés à la main ; les autres suivent les règles (ticket n°20). */
  usageOverrides: Partial<Record<Usage, boolean>>
  /** Tags rapides posés sur la photo (ticket n°23) : défauts, ambiances, tags libres. */
  quickTags: QuickTag[]
  /** Catégorie posée par la roue (Détails, Autre…) : place de son autocollant, en %. */
  categoryAt?: { x: number; y: number }
  /** Aspects réglés avec la bague (ticket n°62) : un tag par outil (cadrage, regard…). */
  aspects?: Record<string, string>
}

/** Un tag rapide posé, avec son type (un « défaut » retire l'Expo). */
export type QuickTag = { id: string; kind: TagKind }

export function newDraft(photoId: string, size = { width: 0, height: 0 }): Draft {
  return {
    photoId,
    category: null,
    subjects: [],
    love: null,
    sharpness: null,
    ...size,
    usageOverrides: {},
    quickTags: [],
  }
}

/** Usages affichés pour la photo : ceux des règles, sauf ceux qu'elle a changés. */
export function usagesOf(draft: Draft) {
  const hasDefect = draft.quickTags.some((tag) => tag.kind === 'defect')
  return resolveUsages(suggestUsages({ ...draft, hasDefect }), draft.usageOverrides)
}

/** Règle un aspect avec la bague (null : rien de précisé). */
export function setAspect(draft: Draft, toolId: string, tagId: string | null): Draft {
  const { [toolId]: _previous, ...others } = draft.aspects ?? {}
  return { ...draft, aspects: tagId ? { ...others, [toolId]: tagId } : others }
}

/** Pose ou retire un tag rapide. */
export function toggleQuickTag(draft: Draft, tag: QuickTag): Draft {
  const already = draft.quickTags.some((applied) => applied.id === tag.id)
  return {
    ...draft,
    quickTags: already
      ? draft.quickTags.filter((applied) => applied.id !== tag.id)
      : [...draft.quickTags, tag],
  }
}

/** Un tap sur un usage l'inverse (et le marque comme choisi à la main). */
export function toggleUsage(draft: Draft, usage: Usage): Draft {
  const current = usagesOf(draft).find((item) => item.usage === usage)?.enabled ?? false
  return { ...draft, usageOverrides: { ...draft.usageOverrides, [usage]: !current } }
}

/** Ajoute le sujet s'il n'est pas choisi, le retire sinon (plusieurs sujets possibles). */
export function toggleSubject(draft: Draft, subject: ChosenSubject): Draft {
  const already = draft.subjects.some((chosen) => chosen.id === subject.id)
  return {
    ...draft,
    subjects: already
      ? draft.subjects.filter((chosen) => chosen.id !== subject.id)
      : [...draft.subjects, subject],
  }
}

/**
 * La décision finale sur une photo gardée (ticket n°30) : par un glissement.
 * « Belle » et « Waouh » donnent le coup de cœur. Vers le haut, la photo est un Waouh qui
 * part dans les usages choisis : Expo, Insta, ou les deux (le geste décide, pas les règles).
 */
export type Verdict = 'keep' | 'love' | 'expo' | 'insta' | 'both'

export const VERDICT_LOVE: Record<Verdict, number> = { keep: 3, love: 4, expo: 4, insta: 4, both: 4 }

/** Usages imposés par un glissement vers le haut. */
const VERDICT_USAGES: Partial<Record<Verdict, Partial<Record<Usage, boolean>>>> = {
  expo: { expo: true, insta: false },
  insta: { insta: true, expo: false },
  both: { expo: true, insta: true },
}

/** Netteté par défaut : « Nette », tant que la bague n'a pas été tournée. */
export const DEFAULT_SHARPNESS = 3

/** Catégorie de la photo : celle choisie, sinon celle de son premier sujet. */
export function categoryOf(
  draft: Draft,
  subjects: { id: string; category: string | null }[],
): CategoryId | null {
  if (draft.category) return draft.category
  for (const chosen of draft.subjects) {
    const category = subjects.find((subject) => subject.id === chosen.id)?.category
    if (category && (CATEGORY_IDS as readonly string[]).includes(category)) return category as CategoryId
  }
  return null
}

/** La photo dit-elle ce qu'on y voit : un thème, un sujet ou un tag libre ? */
export function isTagged(draft: Draft): boolean {
  return (
    draft.category !== null || draft.subjects.length > 0 || draft.quickTags.some((tag) => tag.kind === 'free')
  )
}

/**
 * La photo telle qu'elle sera enregistrée. Sans tag, elle est gardée quand même (22/12) : elle
 * ira dans le dossier « Sans tag » de la galerie, à compléter plus tard.
 */
export function decide(draft: Draft, verdict: Verdict, category: CategoryId | null): Draft {
  return {
    ...draft,
    category: draft.category ?? category,
    love: VERDICT_LOVE[verdict],
    sharpness: draft.sharpness ?? DEFAULT_SHARPNESS,
    usageOverrides: { ...draft.usageOverrides, ...VERDICT_USAGES[verdict] },
  }
}

/** Les gestes à enregistrer quand la photo est entièrement triée. */
export function gesturesForDraft(draft: Draft): Gesture[] {
  const gestures: Gesture[] = []
  if (draft.category)
    gestures.push({ type: 'photo.categorize', photoId: draft.photoId, category: draft.category })
  for (const subject of draft.subjects) {
    gestures.push({ type: 'photo.tag', photoId: draft.photoId, tagId: subject.id, via: subject.via })
  }
  for (const tag of draft.quickTags) {
    gestures.push({ type: 'photo.tag', photoId: draft.photoId, tagId: tag.id })
  }
  for (const tagId of Object.values(draft.aspects ?? {})) {
    gestures.push({ type: 'photo.tag', photoId: draft.photoId, tagId })
  }
  if (draft.love !== null || draft.sharpness !== null) {
    gestures.push({
      type: 'photo.rate',
      photoId: draft.photoId,
      ...(draft.love !== null && { love: draft.love }),
      ...(draft.sharpness !== null && { sharpness: draft.sharpness }),
    })
  }
  for (const { usage, enabled, forced } of usagesOf(draft)) {
    gestures.push({ type: 'photo.usage', photoId: draft.photoId, usage, enabled, forced })
  }
  gestures.push({ type: 'photo.complete', photoId: draft.photoId })
  return gestures
}

/** Les gestes pour écarter la photo, quelle que soit l'étape. */
export function rejectGestures(photoId: string): Gesture[] {
  return [{ type: 'photo.reject', photoId }]
}

/** Mots d'encouragement (ticket n°25) : une vingtaine, pour ne jamais lasser. */
export const CHEERS = [
  'Hey, trop bien !',
  'Joli !',
  'Bien vu !',
  'Ça avance !',
  'Top !',
  'Parfait !',
  'Bravo !',
  'Et une de plus !',
  'Super !',
  'Magnifique !',
  'Quel regard !',
  'Belle prise !',
  'Tu gères !',
  'Encore une !',
  'Superbe !',
  'Waouh !',
  'Bel œil !',
  'La Réserve grandit !',
  'Quel voyage !',
  'Trop beau !',
  'En plein dans le mille !',
  'Au top !',
] as const

/** Un mot au hasard, jamais deux fois le même à la suite. */
export function nextCheer(previous: string | null, random: () => number = Math.random): string {
  const choices = CHEERS.filter((cheer) => cheer !== previous)
  return choices[Math.floor(random() * choices.length)] ?? CHEERS[0]
}
