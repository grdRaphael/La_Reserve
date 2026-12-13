import { gsap } from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { Flip } from 'gsap/Flip'

gsap.registerPlugin(Flip, CustomEase)

/**
 * Les mouvements de la galerie (retour du 13/12 : « ajouter des animations quand je passe d'un
 * dossier à son contenu »). Un léger ressort, comme les cartes de l'App Store : ça dépasse un
 * tout petit peu, puis ça se pose.
 */
export const SPRING = CustomEase.create(
  'reserve-ressort',
  'M0,0 C0.16,0.84 0.3,1.04 0.52,1.025 0.72,1.012 0.86,1 1,1',
)

/** « Réduire les animations » est activé sur l'iPhone : on garde de simples fondus, très courts. */
export function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Durée d'un mouvement, ou presque rien si l'iPhone demande moins d'animations. */
export function duration(seconds: number): number {
  return reducedMotion() ? Math.min(seconds, 0.12) : seconds
}

export { Flip, gsap }
