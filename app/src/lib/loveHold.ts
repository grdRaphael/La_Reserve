/**
 * « Waouh » se mérite (retour du 22/12) : « garder » et « Waouh » se confondaient, séparés par la
 * seule distance. Il faut maintenant tenir la photo dans la zone jusqu'à ce que le cœur soit
 * plein, comme les actions « maintenir » des jeux vidéo. Sortir de la zone vide le cœur ;
 * lâcher avant la fin garde la photo, sans « Waouh ».
 */

/** Le temps de remplir le cœur (ms) : assez pour le vouloir, trop peu pour attendre. */
export const HOLD_MS = 450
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

export class LoveHold {
  private level = 0
  private at = 0
  inside = false

  /** Le niveau du cœur, de 0 à 1. */
  levelAt(now: number): number {
    const elapsed = now - this.at
    const level = this.level + (this.inside ? elapsed / HOLD_MS : -elapsed / DRAIN_MS)
    return Math.min(1, Math.max(0, level))
  }

  /** Le doigt entre dans la zone : renvoie le temps qu'il reste à tenir (ms). */
  enter(now: number): number {
    this.settle(now, true)
    return (1 - this.level) * HOLD_MS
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
