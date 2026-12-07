/**
 * Où s'arrête la règle photo quand on la lâche (retour du 07/12) : un coup sec avance d'un seul
 * cran, quelle que soit sa force. C'est le réglage « un geste, un cran » des listes à crans
 * (CSS `scroll-snap-stop: always`, les vidéos qu'on fait défiler une par une) : la mémoire du
 * geste suffit, deux coups secs pour deux crans. Un glissement lent, lui, s'arrête au cran le
 * plus proche, pour aller loin d'un seul geste.
 */

/** Au-dessus de cette vitesse (crans par seconde), le geste est un coup sec. */
export const FLICK_SPEED = 1.6

export function releaseStop({
  start,
  position,
  speed,
  last,
}: {
  /** Le cran d'où part le geste. */
  start: number
  /** Où est la règle au moment où on la lâche (en crans, peut dépasser les bouts). */
  position: number
  /** Vitesse au moment de lâcher, en crans par seconde (signe : sens du geste). */
  speed: number
  last: number
}): number {
  const clamp = (value: number) => Math.min(last, Math.max(0, value))
  const nearest = clamp(Math.round(position))
  if (Math.abs(speed) < FLICK_SPEED) return nearest
  const origin = Math.round(start)
  // Un coup sec : un cran dans son sens, ou plus si le doigt avait déjà glissé plus loin.
  return speed > 0 ? clamp(Math.max(origin + 1, nearest)) : clamp(Math.min(origin - 1, nearest))
}
