/**
 * Les glissements de la photo (ticket n°30) : une direction = une décision.
 *
 * ← écarter (corbeille réversible) · → garder (« Belle ») · → loin : coup de cœur
 * (« Waouh ») · ↓ plus tard (la photo reviendra).
 *
 * Vers le haut (retour du 03/12) : la photo part dans les usages. Tout droit = Expo et
 * Insta ; en penchant vers la gauche (↖) = Insta seulement ; vers la droite (↗) = Expo
 * seulement.
 */

import type { Point } from './throw'

export type SwipeAction = 'reject' | 'keep' | 'love' | 'expo' | 'insta' | 'both' | 'later'

/** Distance (px) à partir de laquelle un glissement relâché décide. */
export const COMMIT_DISTANCE = 100
/** Vers la droite, au-delà de cette distance : coup de cœur au lieu de « garder ». */
export const LONG_DISTANCE = 210
/** En dessous, le doigt n'a pas bougé : c'est un tap (ou un appui long). */
export const TAP_DISTANCE = 8

export type SwipeReading = {
  /** Action annoncée à l'écran pendant le glissement (même avant le seuil). */
  action: SwipeAction | null
  /** 0 au départ, 1 au seuil de décision. */
  progress: number
  /** Le glissement relâché maintenant décide-t-il ? */
  committed: boolean
}

/** Vers le haut, au-delà de cet angle par rapport à la verticale : Insta (↖) ou Expo (↗). */
export const UP_LEAN_DEGREES = 20
/** Vers le haut, on reste dans la famille « usages » jusqu'à cet angle (au-delà : gauche ou droite). */
const UP_FAMILY_DEGREES = 55

export function readSwipe(dx: number, dy: number): SwipeReading {
  if (Math.hypot(dx, dy) < TAP_DISTANCE) return { action: null, progress: 0, committed: false }
  // Vers le haut : on regarde l'inclinaison par rapport à la verticale.
  const lean = (Math.atan2(dx, -dy) * 180) / Math.PI
  if (dy < 0 && Math.abs(lean) <= UP_FAMILY_DEGREES) {
    const distance = Math.hypot(dx, dy)
    const action: SwipeAction = lean <= -UP_LEAN_DEGREES ? 'insta' : lean >= UP_LEAN_DEGREES ? 'expo' : 'both'
    return {
      action,
      progress: Math.min(1, distance / COMMIT_DISTANCE),
      committed: distance >= COMMIT_DISTANCE,
    }
  }
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  const distance = horizontal ? Math.abs(dx) : Math.abs(dy)
  const action: SwipeAction = horizontal
    ? dx < 0
      ? 'reject'
      : dx >= LONG_DISTANCE
        ? 'love'
        : 'keep'
    : 'later'
  return { action, progress: Math.min(1, distance / COMMIT_DISTANCE), committed: distance >= COMMIT_DISTANCE }
}

/** Une pichenette (retour du 07/12) : assez vive (px/ms), elle décide sans aller jusqu'au seuil. */
export const FLICK_SPEED = 0.5
/** Mais pas un simple frôlement. */
export const FLICK_DISTANCE = 30

/** Ce qui annonce une décision, lâché à cette vitesse : est-ce décidé ? Un doigt qui revient annule. */
export function decides(reading: SwipeReading, offset: Point, velocity: Point): boolean {
  const distance = Math.hypot(offset.x, offset.y)
  if (!reading.action || distance === 0) return false
  const speed = (offset.x * velocity.x + offset.y * velocity.y) / distance
  if (speed <= -FLICK_SPEED) return false
  return reading.committed || (speed >= FLICK_SPEED && distance >= FLICK_DISTANCE)
}

/** L'envol de la photo : où elle va, en combien de temps, et comment elle accélère. */
export type Flight = Point & { ms: number; ease: string }

/** Temps de l'envol avant la photo suivante ; une photo lancée vite part plus vite. */
const FLY_MS = 200
const FLY_MIN_MS = 140

/**
 * La photo lâchée continue sur la lancée du doigt : même direction, et même vitesse au départ
 * (la pente de la courbe). Sans geste (clavier), elle part de l'arrêt.
 */
export function flightOf(
  action: SwipeAction,
  screen: { width: number; height: number },
  release: { offset: Point; velocity: Point } = { offset: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } },
): Flight {
  const { width, height } = screen
  const { offset, velocity } = release
  const exits: Record<SwipeAction, Point> = {
    reject: { x: -width * 1.4, y: 40 },
    keep: { x: width * 1.4, y: 40 },
    love: { x: width * 1.4, y: 40 },
    both: { x: 0, y: -height },
    insta: { x: -width * 0.8, y: -height },
    expo: { x: width * 0.8, y: -height },
    later: { x: 0, y: height },
  }
  const to = exits[action]
  if (offset.x === 0 && offset.y === 0) return { ...to, ms: FLY_MS, ease: 'ease-in' }

  const [main, cross] = action === 'reject' || action === 'keep' || action === 'love' ? AXES.x : AXES.y
  const run = to[main] - offset[main]
  // Le doigt presque arrêté n'a plus de direction : on garde celle du glissement.
  const heading = velocity[main] * Math.sign(run) >= 0.3 ? velocity : offset
  const lean = heading[main] === 0 ? 0 : Math.max(-1, Math.min(1, heading[cross] / heading[main]))
  to[cross] = offset[cross] + run * lean

  const move = { x: to.x - offset.x, y: to.y - offset.y }
  const distance = Math.hypot(move.x, move.y)
  const speed = Math.max(0, (move.x * velocity.x + move.y * velocity.y) / distance)
  const ms = Math.round(Math.max(FLY_MIN_MS, Math.min(FLY_MS, distance / Math.max(speed, 0.01))))
  const slope = Math.min(1, (speed * ms) / distance)
  const ease = `cubic-bezier(0.35, ${(0.35 * slope).toFixed(3)}, 0.7, ${(0.5 + 0.2 * slope).toFixed(3)})`
  return { ...to, ms, ease }
}

const AXES = { x: ['x', 'y'], y: ['y', 'x'] } as const

/**
 * Ce que l'écran affiche pour chaque action : mot, icône et teinte du fond. Les usages ont leurs
 * carrés d'application (UsageTiles) plutôt qu'un emoji (retour du 11/12) ; écarter, le pouce
 * vers le bas, en face du pouce levé de « garder ».
 */
export const SWIPE_LOOK: Record<
  SwipeAction,
  { label: string; emoji?: string; tiles?: ('insta' | 'expo')[]; tint: string }
> = {
  reject: { label: 'ÉCARTER', emoji: '👎', tint: '255 92 122' },
  keep: { label: 'GARDER', emoji: '👍', tint: '72 214 140' },
  love: { label: 'WAOUH', emoji: '😍', tint: '255 120 190' },
  expo: { label: 'EXPO', tiles: ['expo'], tint: '255 196 70' },
  insta: { label: 'INSTA', tiles: ['insta'], tint: '236 72 153' },
  both: { label: 'EXPO + INSTA', tiles: ['expo', 'insta'], tint: '255 150 90' },
  later: { label: 'PLUS TARD', emoji: '⏳', tint: '120 150 255' },
}

/** Garde le doigt sur l'élément même s'il en sort (sans effet si le navigateur refuse). */
export function capturePointer(event: { currentTarget: Element; pointerId: number }) {
  try {
    event.currentTarget.setPointerCapture(event.pointerId)
  } catch {
    // pointeur déjà relâché : rien à capturer
  }
}
