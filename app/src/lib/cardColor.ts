/** Carte claire (zèbre, guépard…) : son nom s'écrit en foncé pour rester lisible. */
export function isLightColor(hex: string): boolean {
  const value = hex.replace('#', '')
  if (value.length !== 6) return false
  const [r, g, b] = [0, 2, 4].map((start) => Number.parseInt(value.slice(start, start + 2), 16) / 255)
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0) > 0.62
}

/** Les cartes se chevauchent : chacune dépasse de la précédente de cette part de sa largeur. */
const OVERLAP = 0.52

/** Largeur maximale d'une carte (grand écran). */
export const CARD_MAX_WIDTH = 132
/** Hauteur d'une carte : 1,6 × sa largeur (cartes plus grandes, retour du 07/12). */
export const CARD_RATIO = 1.6

/**
 * Taille des cartes pour occuper toute la largeur (retours des 04 et 07/12) : n cartes qui se
 * chevauchent remplissent la main, sans dépasser 132 px de large.
 */
export function cardSize(available: number, count: number) {
  const width = Math.min(CARD_MAX_WIDTH, Math.floor(available / (1 + (Math.max(count, 1) - 1) * OVERLAP)))
  return { width, height: Math.round(width * CARD_RATIO), spacing: width * OVERLAP }
}
