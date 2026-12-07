/** Les trois crans de la bague de mise au point (ticket n°61) : netteté 3, 2 et 1. */
export const FOCUS_STOPS = [
  { sharpness: 3, label: 'Net' },
  { sharpness: 2, label: 'Flou joli' },
  { sharpness: 1, label: 'Flou raté' },
] as const

/** Le cran d'une netteté (null : pas encore jugée, donc nette). */
export function stopOf(sharpness: number | null): number {
  const index = FOCUS_STOPS.findIndex((stop) => stop.sharpness === (sharpness ?? 3))
  return index === -1 ? 0 : index
}
