import gsap from 'gsap'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import type { PhotoCard } from '../../../shared/api'

gsap.registerPlugin(MotionPathPlugin)

/** Quand la photo touche le paquet (s) : les cartes sautillent juste après (styles.css). */
const LANDING = 0.66

/**
 * « Taguer » (demande du 22/12) : la vignette se décolle de la bulle, fait une boucle du côté des
 * gardées en grandissant, et se repose sur le paquet, comme une photo qu'on lance sur une table.
 * Renvoie de quoi tout arrêter.
 */
export function flyBack(from: DOMRect, photo: PhotoCard, card: HTMLElement, onLand: () => void) {
  const deck = (card.offsetParent ?? document.body).getBoundingClientRect()
  const width = card.offsetWidth
  const height = card.offsetHeight
  // La place de la photo dans la mise en page, sans les transformations en cours.
  const to = {
    x: deck.left + card.offsetLeft + width / 2,
    y: deck.top + card.offsetTop + height / 2,
  }
  const start = { x: from.left + from.width / 2, y: from.top + from.height / 2 }

  const flyer = document.createElement('div')
  flyer.className = 'photo-return'
  flyer.setAttribute('aria-hidden', 'true')
  // La vignette tout de suite ; la grande par-dessus, dès qu'elle est prête.
  for (const src of [photo.thumbUrl, photo.displayUrl]) {
    const image = new Image()
    image.src = src
    image.alt = ''
    flyer.append(image)
  }
  document.body.append(flyer)

  gsap.set(flyer, {
    xPercent: -50,
    yPercent: -50,
    ...start,
    width: from.width,
    height: from.height,
    borderRadius: 10,
  })
  const flight = { duration: LANDING - 0.12, ease: 'power2.inOut' }
  const timeline = gsap
    .timeline({ onComplete: () => flyer.remove() })
    // Elle se décolle de la bulle…
    .to(flyer, { y: start.y - 9, scale: 1.28, rotation: -9, duration: 0.14, ease: 'power2.out' })
    // … passe par la droite, d'où elle était partie, en grandissant…
    .to(
      flyer,
      {
        motionPath: {
          path: [{ x: to.x + width * 0.2, y: start.y + (to.y - start.y) * 0.42 }, to],
          curviness: 1.3,
        },
        ...flight,
      },
      0.12,
    )
    .to(flyer, { width, height, borderRadius: 26, scale: 1.05, ...flight }, 0.12)
    .to(flyer, { rotation: 7, duration: 0.3, ease: 'sine.inOut' }, 0.14)
    .to(flyer, { rotation: 0, duration: 0.42, ease: 'back.out(2.4)' }, 0.44)
    // … et se pose, avec un petit rebond.
    .to(flyer, { scale: 1, duration: 0.34, ease: 'back.out(3)' }, LANDING)
    .call(onLand, undefined, LANDING + 0.34)
    .to(flyer, { autoAlpha: 0, duration: 0.12 }, LANDING + 0.38)

  return () => {
    timeline.kill()
    flyer.remove()
  }
}
