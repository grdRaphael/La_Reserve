/**
 * Lancer une carte sur la photo (ticket n°30), sur l'idée de Pokémon GO : une pichenette
 * vers le haut, et la carte continue sa course jusqu'à la photo, où elle se colle.
 */

export type Point = { x: number; y: number }
export type Box = { left: number; top: number; width: number; height: number }

/** Vitesse vers le haut (px/ms) à partir de laquelle un geste lâché devient un lancer. */
export const THROW_SPEED = 0.35
/** Ou une distance vers le haut suffisante, même lente. */
export const THROW_LIFT = 60
/** Durée de vol pour prolonger la trajectoire. */
const FLIGHT_MS = 220

/** Le geste lâché est-il un lancer vers la photo ? */
export function isThrow(lift: number, velocity: Point): boolean {
  return lift >= THROW_LIFT || -velocity.y >= THROW_SPEED
}

/**
 * Où la carte atterrit : la trajectoire prolongée, ramenée sur la photo (avec une marge,
 * pour que l'autocollant ne déborde pas). Résultat en % de la photo.
 */
export function landing(release: Point, velocity: Point, photo: Box): Point {
  const x = release.x + velocity.x * FLIGHT_MS
  // Une carte lancée du bas monte au moins jusqu'au milieu de la photo.
  const y = Math.min(release.y + velocity.y * FLIGHT_MS, photo.top + photo.height * 0.6)
  return toPercent({ x, y }, photo)
}

/** Point de l'écran → position sur la photo, en %, gardée à l'intérieur. */
export function toPercent(point: Point, photo: Box): Point {
  const clamp = (value: number) => Math.min(88, Math.max(12, value))
  return {
    x: clamp(((point.x - photo.left) / Math.max(1, photo.width)) * 100),
    y: clamp(((point.y - photo.top) / Math.max(1, photo.height)) * 100),
  }
}

/** Vitesse à la fin d'un geste, d'après ses derniers points (px/ms). */
export function velocityOf(samples: { x: number; y: number; t: number }[]): Point {
  const last = samples.at(-1)
  const first = samples.find((sample) => last && last.t - sample.t <= 80) ?? samples[0]
  if (!first || !last || last.t === first.t) return { x: 0, y: 0 }
  return { x: (last.x - first.x) / (last.t - first.t), y: (last.y - first.y) / (last.t - first.t) }
}

/** Places possibles d'un autocollant posé d'un tap (sans point d'atterrissage). */
export const DEFAULT_SPOTS = [
  { x: 24, y: 24 },
  { x: 72, y: 70 },
  { x: 74, y: 24 },
  { x: 26, y: 70 },
  { x: 50, y: 46 },
]

/** La place libre la plus éloignée des autocollants déjà posés. */
export function freeSpot(taken: { x: number; y: number }[]): { x: number; y: number } {
  let best = DEFAULT_SPOTS[0] ?? { x: 50, y: 46 }
  let bestDistance = -1
  for (const spot of DEFAULT_SPOTS) {
    const distance = Math.min(...taken.map((point) => Math.hypot(point.x - spot.x, point.y - spot.y)), 1000)
    if (distance > bestDistance) {
      bestDistance = distance
      best = spot
    }
  }
  return best
}
