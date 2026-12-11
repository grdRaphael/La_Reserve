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

/** Version ordinateur (ticket n°31) : les cartes en grille, dans la colonne de droite. */
export const GRID_COLUMNS = 2
/** Écart entre deux cartes de la grille (px). */
export const GRID_GAP = 14

/** Nombre de rangées de la grille pour `count` cartes. */
export function gridRows(count: number) {
  return Math.max(1, Math.ceil(count / GRID_COLUMNS))
}

/**
 * Taille des cartes en grille : deux par rangée dans la largeur de la colonne, sans dépasser la
 * hauteur disponible ni la taille des cartes du téléphone. Même proportion qu'en éventail.
 */
export function gridCardSize(width: number, height: number, count: number, maxWidth: number, ratio: number) {
  const rows = gridRows(count)
  const byWidth = (width - (GRID_COLUMNS - 1) * GRID_GAP) / GRID_COLUMNS
  const byHeight = (height - (rows - 1) * GRID_GAP) / rows / ratio
  const cardWidth = Math.max(60, Math.floor(Math.min(maxWidth, byWidth, byHeight)))
  return { width: cardWidth, height: Math.round(cardWidth * ratio) }
}

/**
 * Place d'une carte dans la grille, par rapport au point d'ancrage des cartes (en bas, au
 * milieu de la main). Les cartes se lisent dans l'ordre du clavier : 1 en haut à gauche, 2 à sa
 * droite, 3 en dessous… Droites, sans arc : sur ordinateur, on vise à la souris.
 */
export function gridPose(index: number, count: number, size: { width: number; height: number }) {
  const rows = gridRows(count)
  const row = Math.floor(index / GRID_COLUMNS)
  const column = index % GRID_COLUMNS
  // Une carte seule sur sa rangée se met au milieu.
  const inRow = Math.min(GRID_COLUMNS, count - row * GRID_COLUMNS)
  const offset = column - (inRow - 1) / 2
  return {
    x: offset * (size.width + GRID_GAP),
    y: (row - (rows - 1)) * (size.height + GRID_GAP),
    rotation: 0,
  }
}
