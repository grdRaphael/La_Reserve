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

/** Netteté jugée à l'œil : 3 Nette, 2 Légèrement floue, 1 Floue. */
export const SHARPNESS_LEVELS = [
  { value: 3, label: 'Nette' },
  { value: 2, label: 'Légèrement floue' },
  { value: 1, label: 'Floue' },
] as const

/** Un sujet choisi, et comment : parmi les suggestions ou par la recherche. */
export type ChosenSubject = {
  id: string
  via: 'suggestion' | 'search'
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
 * La décision finale sur une photo gardée (ticket n°30) : par un glissement ou un bouton.
 * « Bof », « Belle » et « Waouh » donnent le coup de cœur ; « Expo » vaut un Waouh et
 * met la photo dans l'Expo, même si les règles ne l'y auraient pas mise.
 */
export type Verdict = 'bof' | 'keep' | 'love' | 'expo'

export const VERDICT_LOVE: Record<Verdict, number> = { bof: 2, keep: 3, love: 4, expo: 4 }

/** Netteté par défaut : « Nette ». Un tap sur la puce la change (ticket n°43 la devinera). */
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

/**
 * La photo telle qu'elle sera enregistrée, ou null s'il manque la catégorie (aucun sujet :
 * on la demande alors d'un tap).
 */
export function decide(draft: Draft, verdict: Verdict, category: CategoryId | null): Draft | null {
  const chosen = draft.category ?? category
  if (!chosen) return null
  return {
    ...draft,
    category: chosen,
    love: VERDICT_LOVE[verdict],
    sharpness: draft.sharpness ?? DEFAULT_SHARPNESS,
    usageOverrides: verdict === 'expo' ? { ...draft.usageOverrides, expo: true } : draft.usageOverrides,
  }
}

/** Puce de netteté : Nette → Légèrement floue → Floue → Nette. */
export function cycleSharpness(draft: Draft): Draft {
  const current = draft.sharpness ?? DEFAULT_SHARPNESS
  return { ...draft, sharpness: current === 1 ? 3 : current - 1 }
}

/**
 * Usages affichés avant la décision : ceux qu'aurait une photo gardée (« Belle »), avec
 * la netteté choisie. Ils se recalculent pour de bon au moment de la décision.
 */
export function previewUsages(draft: Draft) {
  return usagesOf({
    ...draft,
    love: draft.love ?? VERDICT_LOVE.keep,
    sharpness: draft.sharpness ?? DEFAULT_SHARPNESS,
  })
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
