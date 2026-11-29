/** Distance (px) à partir de laquelle un glissement vers le bas écarte la photo. */
export const REJECT_DISTANCE = 110

/**
 * Glissement vers le bas (ticket n°24) : seulement s'il est franchement vertical,
 * pour ne pas confondre avec un défilement horizontal des tags rapides.
 */
export function swipeOffset(dx: number, dy: number): number {
  return dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.2 ? dy : 0
}

/** Le glissement relâché écarte-t-il la photo ? */
export function isRejectSwipe(dx: number, dy: number): boolean {
  return swipeOffset(dx, dy) >= REJECT_DISTANCE
}
