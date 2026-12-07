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
export function burstFrom(element: HTMLElement | null, colors: string[], big = false) {
  const rect = element?.getBoundingClientRect()
  const origin = rect
    ? {
        x: (rect.left + rect.width / 2) / window.innerWidth,
        y: (rect.top + rect.height / 2) / window.innerHeight,
      }
    : { x: 0.5, y: 0.7 }
  void confetti({
    // Un « Waouh » mérite une explosion plus grosse (ticket n°26).
    particleCount: big ? 150 : 70,
    spread: big ? 110 : 65,
    startVelocity: big ? 55 : 40,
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

/** Couleurs de tous les sujets choisis, mélangées (lion + zèbre = ambre, noir et blanc). */
export function mixedColors(subjects: { id: string; color: string | null }[]): string[] {
  return [...new Set(subjects.flatMap((subject) => fireworkColors(subject.id, subject.color)))]
}

/** Petit rebond « ressort » du bouton touché (ticket n°25), sans bloquer le tri. */
export function spring(element: HTMLElement | null) {
  if (!element) return
  element.classList.remove('spring')
  // Relance l'animation même si on touche deux fois de suite le même bouton.
  void element.offsetWidth
  element.classList.add('spring')
  element.addEventListener('animationend', () => element.classList.remove('spring'), { once: true })
}

/** Quelques éclats ronds autour d'un bouton qu'on vient d'enfoncer (la grosse bulle OK). */
export function pop({ x, y }: { x: number; y: number }, colors: string[], zIndex: number) {
  void confetti({
    particleCount: 34,
    spread: 360,
    startVelocity: 22,
    gravity: 0.7,
    ticks: 70,
    scalar: 0.9,
    shapes: ['circle'],
    origin: { x: x / window.innerWidth, y: y / window.innerHeight },
    colors,
    zIndex,
    disableForReducedMotion: true,
  })
}
