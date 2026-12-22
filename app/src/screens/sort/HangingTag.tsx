import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useRef } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { vibrate } from '../../lib/sound'

gsap.registerPlugin(useGSAP)

/** Le temps de la voir se balancer, de lire et de la toucher (s). */
const STAY = 6
/** Le balancier : l'angle de chaque élan, de moins en moins fort, et sa durée (s). */
const SWING: [number, number][] = [
  [30, 0.3],
  [-19, 0.5],
  [12, 0.48],
  [-7, 0.46],
  [3, 0.44],
  [0, 0.4],
]

/**
 * Photo gardée sans tag (demandes du 22/12) : elle file sur le tas « Gardées », et une étiquette
 * vide en tombe au bout de sa ficelle, puis se balance. La toucher rappelle la photo ; sinon elle
 * remonte toute seule. Jamais un barrage : https://alistapart.com/article/neveruseawarning/
 */
export function HangingTag({
  photo,
  fromCenter,
  onTag,
  onClose,
}: {
  photo: PhotoCard
  /** Après un « Waouh » vers le haut : la photo part du milieu, où on vient de la voir. */
  fromCenter: boolean
  onTag: () => void
  onClose: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useGSAP(
    () => {
      const element = root.current
      const stage = element?.parentElement
      if (!element || !stage) return
      const area = stage.getBoundingClientRect()
      const stack = stage.querySelector('.pile.kept .pile-stack')
      const knot = stage.querySelector('.pile.kept .pile-badge')?.getBoundingClientRect()
      // La ficelle est nouée au ✓ du tas ; l'étiquette reste dans l'écran.
      const pin = {
        x: Math.min(knot ? knot.left + knot.width / 2 - area.left : area.width, area.width - 45),
        y: knot ? knot.bottom - area.top - 5 : 12,
      }
      gsap.set(element, { left: pin.x, top: pin.y, visibility: 'visible' })

      const timeline = gsap.timeline({ onComplete: () => closeRef.current() })
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        timeline.set('.hang-photo', { autoAlpha: 0 }).to({}, { duration: STAY })
        return
      }

      const start = fromCenter
        ? { x: area.width / 2 - pin.x, y: area.height * 0.4 - pin.y }
        : { x: area.width - pin.x + 40, y: area.height * 0.4 - pin.y }
      timeline
        // La photo saute sur le tas.
        .fromTo(
          '.hang-photo',
          { ...start, scale: 1.5, rotation: fromCenter ? 0 : 24 },
          { x: 0, scale: 0.6, rotation: -10, duration: 0.4, ease: 'power1.in' },
          0,
        )
        .to('.hang-photo', { y: -14, duration: 0.4, ease: 'back.in(1.6)' }, 0)
        .to('.hang-photo', { autoAlpha: 0, duration: 0.08 }, 0.38)
      if (stack)
        timeline.fromTo(
          stack,
          { scale: 1.35 },
          { scale: 1, duration: 0.6, ease: 'elastic.out(1.2, 0.4)', immediateRender: false },
          0.4,
        )
      timeline
        // L'étiquette tombe au bout de la ficelle…
        .fromTo('.hang-swing', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.06 }, 0.42)
        .fromTo('.hang-string', { scaleY: 0 }, { scaleY: 1, duration: 0.34, ease: 'back.out(2.6)' }, 0.42)
        .fromTo(
          '.hang-tag',
          { y: -46, scale: 0.3 },
          { y: 0, scale: 1, duration: 0.34, ease: 'back.out(2.6)' },
          0.42,
        )
        .fromTo(
          '.hang-missing',
          { scale: 0, rotation: -90 },
          { scale: 1, rotation: 0, duration: 0.5, ease: 'back.out(3)' },
          0.8,
        )
      // … et se balance ; le carton suit la ficelle avec un temps de retard.
      let at = 0.56
      for (const [angle, duration] of SWING) {
        timeline
          .to('.hang-swing', { rotation: angle, duration, ease: 'sine.inOut' }, at)
          .to('.hang-tag', { rotation: angle * 0.4, duration, ease: 'sine.inOut' }, at + 0.09)
        at += duration
      }
      timeline
        // Un petit rappel : elle tire deux fois sur sa ficelle.
        .to('.hang-string', { scaleY: 1.28, duration: 0.13, repeat: 3, yoyo: true, ease: 'power2.out' }, 3.9)
        .to('.hang-tag', { y: 10, duration: 0.13, repeat: 3, yoyo: true, ease: 'power2.out' }, 3.9)
        .to('.hang-go', { scale: 1.14, duration: 0.13, repeat: 3, yoyo: true, ease: 'power2.out' }, 3.9)
        // Personne ne l'a touchée : elle remonte dans le tas.
        .to('.hang-string', { scaleY: 0, duration: 0.28, ease: 'back.in(1.8)' }, STAY)
        .to('.hang-tag', { y: -46, scale: 0.2, duration: 0.28, ease: 'back.in(1.8)' }, STAY)
        .to('.hang-swing', { autoAlpha: 0, duration: 0.06 }, STAY + 0.24)
    },
    { scope: root },
  )

  const pull = () => {
    vibrate()
    if (tag.current) flyToHand(tag.current)
    onTag()
  }

  return (
    <div ref={root} className="hang" role="status" onPointerDown={(event) => event.stopPropagation()}>
      <img className="hang-photo" src={photo.thumbUrl} alt="" />
      <div className="hang-swing">
        <span className="hang-string" aria-hidden="true" />
        <button
          ref={tag}
          type="button"
          className="hang-tag"
          aria-label="Photo gardée sans tag : la taguer"
          onClick={pull}
        >
          <span className="hang-thumb">
            <img src={photo.thumbUrl} alt="" />
            <span className="hang-missing">?</span>
          </span>
          <span className="hang-title">Sans tag !</span>
          <span className="hang-go">Taguer</span>
        </button>
      </div>
    </div>
  )
}

/** La ficelle casse : l'étiquette tournoie jusqu'aux cartes, qui sautillent à son arrivée. */
function flyToHand(tag: HTMLElement) {
  const hand = document.querySelector('.hand')?.getBoundingClientRect()
  if (!hand || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const box = tag.getBoundingClientRect()
  const copy = tag.cloneNode(true) as HTMLElement
  copy.classList.add('loose')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  document.body.append(copy)
  gsap.set(copy, {
    left: box.left + box.width / 2 - tag.offsetWidth / 2,
    top: box.top + box.height / 2 - tag.offsetHeight / 2,
    y: 0,
  })
  const to = {
    x: hand.left + hand.width / 2 - (box.left + box.width / 2),
    y: hand.top + hand.height * 0.4 - (box.top + box.height / 2),
  }
  gsap
    .timeline({ onComplete: () => copy.remove() })
    .to(copy, { y: -26, scale: 1.1, duration: 0.14, ease: 'power2.out' })
    .to(copy, { x: to.x, duration: 0.46, ease: 'power1.out' }, 0.14)
    .to(copy, { y: to.y, rotation: -380, scale: 0.35, duration: 0.46, ease: 'power2.in' }, 0.14)
    .to(copy, { autoAlpha: 0, duration: 0.1 }, 0.52)
}
