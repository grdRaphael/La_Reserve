/**
 * Les glissements de la photo (ticket n°30) : une direction = une décision.
 *
 * ← écarter (corbeille réversible) · → garder (« Belle ») · → loin : coup de cœur
 * (« Waouh ») · ↑ candidate Expo · ↓ plus tard (la photo reviendra).
 */

export type SwipeAction = 'reject' | 'keep' | 'love' | 'expo' | 'later'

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

export function readSwipe(dx: number, dy: number): SwipeReading {
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  const distance = horizontal ? Math.abs(dx) : Math.abs(dy)
  if (distance < TAP_DISTANCE) return { action: null, progress: 0, committed: false }
  let action: SwipeAction
  if (horizontal) action = dx < 0 ? 'reject' : dx >= LONG_DISTANCE ? 'love' : 'keep'
  else action = dy < 0 ? 'expo' : 'later'
  return { action, progress: Math.min(1, distance / COMMIT_DISTANCE), committed: distance >= COMMIT_DISTANCE }
}

/** Ce que l'écran affiche pour chaque action : mot, icône et teinte du fond. */
export const SWIPE_LOOK: Record<SwipeAction, { label: string; emoji: string; tint: string }> = {
  reject: { label: 'ÉCARTER', emoji: '🗑️', tint: '255 92 122' },
  keep: { label: 'GARDER', emoji: '👍', tint: '72 214 140' },
  love: { label: 'WAOUH', emoji: '😍', tint: '255 120 190' },
  expo: { label: 'EXPO', emoji: '🖼️', tint: '255 196 70' },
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
