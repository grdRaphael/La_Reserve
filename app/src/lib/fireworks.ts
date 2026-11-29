import confetti from 'canvas-confetti'

/** Couleurs du feu d'artifice d'un sujet (le zèbre alterne noir et blanc). */
export function fireworkColors(subjectId: string, color: string | null): string[] {
  if (subjectId === 'zebre') return ['#F5F5F5', '#1A1A1A']
  return [color ?? '#F2A93B']
}

/**
 * Feu d'artifice aux couleurs du sujet, qui part du bouton touché (repris du spike).
 * Le ticket n°26 le rendra plus spectaculaire.
 */
export function burstFrom(element: HTMLElement | null, colors: string[]) {
  const rect = element?.getBoundingClientRect()
  const origin = rect
    ? {
        x: (rect.left + rect.width / 2) / window.innerWidth,
        y: (rect.top + rect.height / 2) / window.innerHeight,
      }
    : { x: 0.5, y: 0.7 }
  void confetti({
    particleCount: 70,
    spread: 65,
    startVelocity: 40,
    ticks: 160,
    scalar: 0.9,
    origin,
    colors,
    disableForReducedMotion: true,
  })
}
