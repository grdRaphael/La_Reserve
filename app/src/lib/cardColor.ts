/** Carte claire (zèbre, guépard…) : son nom s'écrit en foncé pour rester lisible. */
export function isLightColor(hex: string): boolean {
  const value = hex.replace('#', '')
  if (value.length !== 6) return false
  const [r, g, b] = [0, 2, 4].map((start) => Number.parseInt(value.slice(start, start + 2), 16) / 255)
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0) > 0.62
}

/** Les cartes se chevauchent : chacune dépasse de la précédente de cette part de sa largeur. */
const OVERLAP = 0.66

/**
 * Taille des cartes pour occuper toute la largeur (retour du 04/12) : n cartes qui se
 * chevauchent remplissent la main, sans dépasser 120 px de large ; hauteur = 1,4 × largeur.
 */
export function cardSize(available: number, count: number) {
  const width = Math.min(120, Math.floor(available / (1 + (Math.max(count, 1) - 1) * OVERLAP)))
  return { width, height: Math.round(width * 1.4), spacing: width * OVERLAP }
}
