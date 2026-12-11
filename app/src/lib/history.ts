import type { PhotoCard } from '../../shared/api'
import { linkExpiry } from './photoQueue'

/** Une photo triée ou écartée récemment, avec un petit résumé pour la reconnaître. */
export type HistoryEntry = {
  photo: PhotoCard
  /** Emoji et texte courts : « 🦁 Lion · Waouh », « 🗑️ Écartée »… */
  emoji: string
  summary: string
  at: number
  /** Ce qu'il faut retirer de la partie en cours si on annule cette photo (ticket n°29). */
  session?: { rejected: boolean; love: number | null; subjectIds: string[] }
  /**
   * Rafale (ticket n°34) : les autres photos parties à la corbeille avec celle-ci. Annuler la
   * photo les fait revenir aussi.
   */
  burstRejected?: string[]
}

/** Nombre de photos gardées dans l'historique (ticket n°22). */
export const HISTORY_MAX = 50

/** Ajoute une photo en tête de l'historique (une photo n'y figure qu'une fois). */
export function pushHistory(history: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [entry, ...history.filter((item) => item.photo.id !== entry.photo.id)].slice(0, HISTORY_MAX)
}

/** Retire une photo de l'historique (quand on la rouvre). */
export function removeFromHistory(history: HistoryEntry[], photoId: string): HistoryEntry[] {
  return history.filter((item) => item.photo.id !== photoId)
}

/**
 * Garde seulement les entrées dont les liens d'images sont encore valables pour au moins
 * une heure (l'historique est relu au lancement de l'app, parfois le lendemain).
 */
export function freshHistory(history: HistoryEntry[], now = Date.now()): HistoryEntry[] {
  return history.filter((item) => linkExpiry(item.photo.displayUrl) > now + 60 * 60 * 1000)
}
