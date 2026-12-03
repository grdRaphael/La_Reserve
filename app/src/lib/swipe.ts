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

/** Ce que l'écran affiche pour chaque action : mot, icône et teinte du fond. */
export const SWIPE_LOOK: Record<SwipeAction, { label: string; emoji: string; tint: string }> = {
  reject: { label: 'ÉCARTER', emoji: '🗑️', tint: '255 92 122' },
  keep: { label: 'GARDER', emoji: '👍', tint: '72 214 140' },
  love: { label: 'WAOUH', emoji: '😍', tint: '255 120 190' },
  expo: { label: 'EXPO', emoji: '🖼️', tint: '255 196 70' },
  insta: { label: 'INSTA', emoji: '📱', tint: '236 72 153' },
  both: { label: 'EXPO + INSTA', emoji: '🖼️📱', tint: '255 150 90' },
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
