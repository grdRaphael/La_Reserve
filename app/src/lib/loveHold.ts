/**
 * « Waouh » se mérite (retour du 22/12) : « garder » et « Waouh » se confondaient, séparés par la
 * seule distance. Il faut maintenant tenir la photo dans la zone jusqu'à ce que le cœur soit
 * plein, comme les actions « maintenir » des jeux vidéo. Sortir de la zone vide le cœur ;
 * lâcher avant la fin garde la photo, sans « Waouh ».
 */

/**
 * Le geste du « Waouh », au choix dans les réglages (demande du 22/12) : vers le haut, puis
 * Insta, Expo ou les deux ; ou à droite en maintenant, et vers le haut pour les usages.
 */
export const LOVE_GESTURES = [
  { id: 'up', label: 'Vers le haut', hint: 'Puis choisir Insta, Expo ou les deux' },
  { id: 'hold', label: 'À droite, en maintenant', hint: 'Vers le haut : Expo et Insta directement' },
] as const

export type LoveGesture = (typeof LOVE_GESTURES)[number]['id']
export const DEFAULT_LOVE_GESTURE: LoveGesture = 'up'

/** Le temps de remplir le cœur, au choix dans les réglages (demande du 22/12). */
export const HOLD_TIMES = [
  { id: 'quick', label: 'Rapide', ms: 450, hint: 'Un peu moins d’une demi-seconde' },
  { id: 'normal', label: 'Normal', ms: 700, hint: 'Un peu plus d’une demi-seconde' },
  { id: 'slow', label: 'Lent', ms: 1100, hint: 'Environ une seconde' },
] as const

export type HoldTimeId = (typeof HOLD_TIMES)[number]['id']
export const DEFAULT_HOLD_TIME: HoldTimeId = 'normal'

/** Il se vide plus vite qu'il ne se remplit. */
export const DRAIN_MS = 220

/** Pendant le remplissage : les crans, en part du temps à tenir, de plus en plus serrés. */
export const RAMP = [0.3, 0.55, 0.75, 0.9]

/** Le motif d'Android : une secousse à l'entrée, puis à chaque cran, de plus en plus longue. */
export function rampPattern(ms: number): number[] {
  const pattern = [16]
  let at = 16
  RAMP.forEach((share, index) => {
    const length = 6 + index * 3
    const gap = Math.max(1, Math.round(ms * share) - at)
    pattern.push(gap, length)
    at += gap + length
  })
  return pattern
}

/** L'écart entre le doigt et le centre du cœur (px), pour que le pouce ne le cache jamais. */
const THUMB_GAP = 130
/** Au plus haut, le cœur entier reste sous l'en-tête. */
const HEART_TOP = 80

/**
 * À quelle hauteur apparaît le cœur, au bord droit : un peu au-dessus du milieu, ou plus haut si
 * le doigt est là, ou en dessous si le doigt est tout en haut.
 */
export function heartHeight(fingerY: number, height: number): number {
  const rest = height * 0.4
  if (Math.abs(rest - fingerY) >= THUMB_GAP) return rest
  const above = fingerY - THUMB_GAP
  return above >= HEART_TOP ? above : fingerY + THUMB_GAP
}

export class LoveHold {
  private level = 0
  private at = 0
  inside = false

  constructor(private readonly holdMs: number) {}

  /** Le niveau du cœur, de 0 à 1. */
  levelAt(now: number): number {
    const elapsed = now - this.at
    const level = this.level + (this.inside ? elapsed / this.holdMs : -elapsed / DRAIN_MS)
    return Math.min(1, Math.max(0, level))
  }

  /** Le doigt entre dans la zone : renvoie le temps qu'il reste à tenir (ms). */
  enter(now: number): number {
    this.settle(now, true)
    return (1 - this.level) * this.holdMs
  }

  /** Le doigt en sort : renvoie le temps que le cœur met à se vider (ms). */
  leave(now: number): number {
    this.settle(now, false)
    return this.level * DRAIN_MS
  }

  private settle(now: number, inside: boolean) {
    this.level = this.levelAt(now)
    this.at = now
    this.inside = inside
  }
}
