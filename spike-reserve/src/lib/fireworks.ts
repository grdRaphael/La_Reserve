import confetti from 'canvas-confetti'

/** Feu d'artifice aux couleurs du sujet, qui part de l'élément touché. */
export function burstFrom(el: HTMLElement | null, colors: string[], big = false) {
  const rect = el?.getBoundingClientRect()
  const origin = rect
    ? {
        x: (rect.left + rect.width / 2) / window.innerWidth,
        y: (rect.top + rect.height / 2) / window.innerHeight,
      }
    : { x: 0.5, y: 0.7 }
  void confetti({
    particleCount: big ? 140 : 70,
    spread: big ? 100 : 65,
    startVelocity: big ? 55 : 40,
    ticks: 160,
    scalar: 0.9,
    origin,
    colors,
    disableForReducedMotion: true,
  })
}

/** Grande célébration plein écran (palier de 10). */
export function celebrate(colors: string[]) {
  const end = performance.now() + 900
  const frame = () => {
    void confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors })
    void confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors })
    if (performance.now() < end) requestAnimationFrame(frame)
  }
  frame()
}
