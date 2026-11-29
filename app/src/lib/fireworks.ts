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

/** Grande célébration plein écran (palier atteint), aux couleurs données. */
export function celebrate(colors: string[]) {
  const end = performance.now() + 1200
  const frame = () => {
    void confetti({ particleCount: 7, angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors })
    void confetti({ particleCount: 7, angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors })
    if (performance.now() < end) requestAnimationFrame(frame)
  }
  frame()
  void confetti({
    particleCount: 160,
    spread: 110,
    startVelocity: 55,
    origin: { y: 0.6 },
    colors,
    disableForReducedMotion: true,
  })
}
