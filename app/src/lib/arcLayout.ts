import type { FanSide, Offset } from './wheel'

/**
 * Le « grand arc » (retour du 06/12 : « un arc de cercle qui prend quasi toute la hauteur
 * de l'écran, avec des cercles beaucoup plus grands ») : les cases suivent un arc collé au
 * bord de l'écran du côté du pouce, bombé vers le milieu, comme les listes courbes des
 * montres Wear OS. La première case est en bas, près du pouce.
 */
export type ArcLayout = {
  /** Centre de chaque case, en px dans l'écran. */
  centers: Offset[]
  /** Diamètre des cases. */
  size: number
  /** Le centre du cercle (hors de l'écran) et son rayon. */
  circle: { center: Offset; radius: number }
}

/** Part de la hauteur de l'écran couverte par l'arc. */
const ARC_SPAN = 0.78
/** Combien l'arc bombe vers le milieu de l'écran (px). */
const BULGE = 84
export const ARC_MAX_SIZE = 84
export const ARC_MIN_SIZE = 54
const GAP = 14

export function arcLayout(
  count: number,
  side: FanSide,
  screen: { width: number; height: number },
  { max, gap }: { max: number; gap: number } = { max: ARC_MAX_SIZE, gap: GAP },
): ArcLayout {
  // `side` = vers où s'ouvre l'éventail : « left » quand le pouce est à droite. L'arc va
  // donc du côté du pouce : à droite pour « left ».
  const onRight = side === 'left'
  const half = (screen.height * ARC_SPAN) / 2
  const middle = screen.height * 0.52
  const radius = (half * half + BULGE * BULGE) / (2 * BULGE)
  const sweep = Math.asin(Math.min(1, half / radius))
  const arcLength = radius * sweep * 2
  const size = Math.round(Math.max(ARC_MIN_SIZE, Math.min(max, arcLength / Math.max(count, 1) - gap)))
  // Les extrémités de l'arc restent à une demi-case (et un peu) du bord.
  const edge = size / 2 + 14
  const apexX = onRight ? screen.width - edge - BULGE : edge + BULGE
  const center = { x: onRight ? apexX + radius : apexX - radius, y: middle }
  // Les cases ne s'étalent que sur la longueur utile : peu de cases restent groupées au milieu bas.
  const used = Math.min(sweep, ((size + gap) * Math.max(count - 1, 0)) / (2 * radius))
  const centers = Array.from({ length: count }, (_, index) => {
    // Du bas (index 0) vers le haut.
    const t = count === 1 ? 0 : 1 - (2 * index) / (count - 1)
    const angle = t * used
    const x = onRight ? center.x - Math.cos(angle) * radius : center.x + Math.cos(angle) * radius
    return { x: Math.round(x), y: Math.round(center.y + Math.sin(angle) * radius) }
  })
  return { centers, size, circle: { center, radius } }
}

/**
 * L'effet loupe (comme le Dock du Mac) : la case sous le doigt grossit, ses voisines un peu.
 * Rend un facteur entre 1 et `max` selon la distance verticale au doigt.
 */
export function magnify(distance: number, size: number, max = 1.28): number {
  const reach = size * 1.6
  if (distance >= reach) return 1
  const closeness = 1 - distance / reach
  return 1 + (max - 1) * closeness * closeness
}

/** Largeur réservée au nom, à côté de chaque case (côté milieu de l'écran). */
export const ARC_LABEL_WIDTH = 170
/** Écart entre la case et son nom (voir .arc-label). */
const LABEL_GAP = 10

/**
 * La case visée : la plus proche en hauteur, si le doigt est dans la bande de l'arc (la
 * case ou son nom). Hors de la bande, rien (toucher à côté ferme la roue).
 */
export function nearestArcItem(
  layout: ArcLayout,
  side: FanSide,
  point: Offset,
  /** Largeur réelle de chaque nom (mesurée à l'écran) ; sinon la largeur maximale. */
  labelWidths: readonly number[] = [],
): number | null {
  const { centers, size } = layout
  if (centers.length === 0) return null
  const onRight = side === 'left'
  let best: number | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  centers.forEach((center, index) => {
    // Le nom, plus l'écart avant lui et un peu de marge pour le doigt.
    const label = (labelWidths[index] ?? ARC_LABEL_WIDTH) + LABEL_GAP + 8
    const inner = onRight ? center.x - size / 2 - label : center.x - size / 2 - 10
    const outer = onRight ? center.x + size / 2 + 10 : center.x + size / 2 + label
    if (point.x < inner || point.x > outer) return
    const distance = Math.abs(center.y - point.y)
    if (distance < bestDistance) {
      best = index
      bestDistance = distance
    }
  })
  return bestDistance <= size / 2 + GAP ? best : null
}
