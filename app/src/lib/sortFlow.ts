import type { SortEvent } from '../../shared/api'
import type { CategoryId } from '../../shared/catalog'

/** Un geste du tri, sans son identifiant ni son heure (ajoutés à l'enregistrement). */
export type Gesture = SortEvent extends infer E
  ? E extends SortEvent
    ? Omit<E, 'id' | 'createdAt'>
    : never
  : never

/** Ce qu'elle décide pour la photo affichée. */
export type Decision = { kind: 'category'; category: CategoryId } | { kind: 'reject' }

/**
 * Traduit une décision en gestes à enregistrer.
 * Étape 1 (ticket n°17) : la catégorie. Tant que les étapes 2 et 3 (sujet, appréciation :
 * tickets n°18 et n°19) n'existent pas, choisir la catégorie termine la photo.
 */
export function gesturesFor(photoId: string, decision: Decision): Gesture[] {
  if (decision.kind === 'reject') return [{ type: 'photo.reject', photoId }]
  return [
    { type: 'photo.categorize', photoId, category: decision.category },
    { type: 'photo.complete', photoId },
  ]
}

/** Petits mots d'encouragement (le ticket n°25 en ajoutera d'autres). */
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
] as const

/** Un mot au hasard, jamais deux fois le même à la suite. */
export function nextCheer(previous: string | null, random: () => number = Math.random): string {
  const choices = CHEERS.filter((cheer) => cheer !== previous)
  return choices[Math.floor(random() * choices.length)] ?? CHEERS[0]
}
