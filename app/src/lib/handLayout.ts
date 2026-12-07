/** Disposition de la main de cartes (ticket n°30, retour du 07/12). */

const TILT = 5
const ARC = 3
/** La carte du milieu (la plus probable) sort un peu du jeu, devant les autres. */
const CENTER_LIFT = 10

/**
 * Place dans l'éventail de la carte de rang `rank` (0 = la plus probable), retour du 07/12 :
 * la meilleure au milieu, sous le pouce, droitière comme gauchère (comme le clavier de
 * l'iPhone met sa meilleure suggestion au centre) ; puis à droite, à gauche, et ainsi de suite.
 */
export function slotOf(rank: number, count: number) {
  const middle = Math.floor((count - 1) / 2)
  const step = Math.ceil(rank / 2)
  return rank % 2 === 1 ? middle + step : middle - step
}

/** Place d'une carte dans l'éventail : en arc, de plus en plus inclinée vers les bords. */
export function cardPose(index: number, count: number, spacing: number) {
  const offset = index - (count - 1) / 2
  const lift = Math.abs(offset) < 0.5 ? CENTER_LIFT : 0
  return { x: offset * spacing, y: offset * offset * ARC - lift, rotation: offset * TILT }
}
