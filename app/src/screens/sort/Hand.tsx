import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useRef } from 'react'
import { isLightColor } from '../../lib/cardColor'
import type { ChosenSubject } from '../../lib/sortFlow'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer, TAP_DISTANCE } from '../../lib/swipe'
import { isThrow, landing, type Point, toPercent, velocityOf } from '../../lib/throw'
import { shortLabel } from '../../lib/wheel'

gsap.registerPlugin(useGSAP)

/** Nombre de cartes en main (la roue s'ouvre sur la photo). */
export const HAND_SIZE = 5

/** Les sujets probables ; un sujet choisi par la roue prend la place de la dernière carte. */
export function cardsInHand(suggestions: SubjectOption[], all: SubjectOption[], chosenIds: Set<string>) {
  const extra = all.filter(
    (subject) => chosenIds.has(subject.id) && !suggestions.some((s) => s.id === subject.id),
  )
  const kept = suggestions.slice(0, Math.max(0, HAND_SIZE - extra.length))
  return [...kept, ...extra]
}

/** Écart entre deux cartes, inclinaison et courbure de l'éventail. */
const SPACING = 56
const TILT = 7
const ARC = 5
/** Une carte jouée (sujet posé) reste en main, un peu sortie du jeu. */
const PLAYED_LIFT = 16

/** Place d'une carte dans l'éventail : en arc, de plus en plus inclinée vers les bords. */
export function cardPose(index: number, count: number) {
  const offset = index - (count - 1) / 2
  return { x: offset * SPACING, y: offset * offset * ARC, rotation: offset * TILT }
}

function photoBox() {
  return document.querySelector('.sort-card.on-top')?.getBoundingClientRect() ?? null
}

/** Durée d'une animation, presque nulle si l'iPhone demande de réduire les animations. */
function seconds(value: number) {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : value
}

type Drag = {
  id: string
  startX: number
  startY: number
  moved: boolean
  samples: { x: number; y: number; t: number }[]
}

/**
 * La main (ticket n°30), comme un éventail de cartes à jouer : les sujets les plus probables
 * pour la photo, distribués en arc. On touche une carte : elle part se coller sur la photo.
 * On peut aussi la tirer et la lancer d'une pichenette (idée de Pokémon GO), ou la poser du
 * doigt à l'endroit voulu. Une carte jouée revient dans la main, sortie du jeu, avec un ✓ ;
 * la toucher de nouveau retire le sujet. Animations : GSAP.
 */
export function Hand({
  cards,
  chosenIds,
  nextSpot,
  onToggle,
}: {
  cards: SubjectOption[]
  chosenIds: Set<string>
  /** Où se colle une carte simplement touchée (place libre sur la photo, en %). */
  nextSpot: Point
  onToggle: (
    subject: SubjectOption,
    via: ChosenSubject['via'],
    element: HTMLElement | null,
    at?: { x: number; y: number },
  ) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const elements = useRef(new Map<string, HTMLButtonElement>())
  const dealt = useRef(new Set<string>())
  const drag = useRef<Drag | null>(null)
  /** Cartes en vol ou en train de revenir : on ne les touche pas pendant ce temps. */
  const busy = useRef(new Set<string>())
  const cardsKey = cards.map((card) => card.id).join('|')
  const chosenKey = [...chosenIds].sort().join('|')

  const restingPose = (id: string) => {
    const index = cards.findIndex((card) => card.id === id)
    const pose = cardPose(index, cards.length)
    return chosenIds.has(id) ? { ...pose, y: pose.y - PLAYED_LIFT } : pose
  }

  // Distribution : les nouvelles cartes arrivent du bas l'une après l'autre ; les autres
  // glissent à leur nouvelle place. Une carte jouée se soulève un peu.
  useGSAP(
    () => {
      let order = 0
      for (const card of cards) {
        const element = elements.current.get(card.id)
        if (!element || busy.current.has(card.id)) continue
        const pose = restingPose(card.id)
        if (!dealt.current.has(card.id)) {
          dealt.current.add(card.id)
          gsap.set(element, {
            x: pose.x,
            y: pose.y + 150,
            rotation: pose.rotation * 3,
            scale: 0.8,
            opacity: 0,
          })
          gsap.to(element, {
            ...pose,
            scale: 1,
            opacity: 1,
            duration: seconds(0.5),
            ease: 'back.out(1.5)',
            delay: order * 0.06,
          })
          order += 1
        } else {
          gsap.to(element, { ...pose, scale: 1, opacity: 1, duration: seconds(0.35), ease: 'back.out(1.6)' })
        }
      }
      // Les cartes parties de la main ne comptent plus comme distribuées.
      for (const id of [...dealt.current]) if (!cards.some((card) => card.id === id)) dealt.current.delete(id)
    },
    { dependencies: [cardsKey, chosenKey], scope: container },
  )

  /** La carte vole jusqu'à la photo en tournoyant, s'y colle, puis revient dans la main. */
  const fly = (subject: SubjectOption, element: HTMLButtonElement, target: Point, at: Point) => {
    busy.current.add(subject.id)
    const from = element.getBoundingClientRect()
    const dx = target.x - (from.left + from.width / 2)
    const dy = target.y - (from.top + from.height / 2)
    const pose = cardPose(
      cards.findIndex((card) => card.id === subject.id),
      cards.length,
    )
    gsap
      .timeline()
      .to(element, {
        x: `+=${dx}`,
        y: `+=${dy}`,
        rotation: '+=540',
        scale: 0.45,
        duration: seconds(0.36),
        ease: 'power2.in',
      })
      .add(() => onToggle(subject, 'suggestion', null, at))
      .set(element, { opacity: 0 })
      .set(element, { x: pose.x, y: pose.y + 150, rotation: pose.rotation * 3, scale: 0.8 })
      .to(element, {
        y: pose.y - PLAYED_LIFT,
        rotation: pose.rotation,
        scale: 1,
        opacity: 1,
        duration: seconds(0.45),
        ease: 'back.out(1.7)',
        delay: 0.1,
        onComplete: () => {
          busy.current.delete(subject.id)
        },
      })
  }

  /** Touchée : la carte part se coller à la prochaine place libre ; déjà jouée : on la reprend. */
  const play = (subject: SubjectOption, element: HTMLButtonElement) => {
    if (busy.current.has(subject.id)) return
    if (chosenIds.has(subject.id)) {
      onToggle(subject, 'suggestion', element)
      return
    }
    const photo = photoBox()
    if (!photo) {
      onToggle(subject, 'suggestion', element)
      return
    }
    const target = {
      x: photo.left + (photo.width * nextSpot.x) / 100,
      y: photo.top + (photo.height * nextSpot.y) / 100,
    }
    fly(subject, element, target, nextSpot)
  }

  const down = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (busy.current.has(subject.id)) return
    capturePointer(event)
    drag.current = {
      id: subject.id,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      samples: [{ x: event.clientX, y: event.clientY, t: performance.now() }],
    }
    // La carte se soulève et se redresse sous le doigt.
    const pose = restingPose(subject.id)
    gsap.to(event.currentTarget, {
      y: pose.y - 22,
      scale: 1.1,
      rotation: 0,
      duration: seconds(0.16),
      ease: 'power2.out',
    })
  }

  const move = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== subject.id) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.moved && Math.hypot(dx, dy) > TAP_DISTANCE) current.moved = true
    current.samples = [
      ...current.samples,
      { x: event.clientX, y: event.clientY, t: performance.now() },
    ].slice(-8)
    if (current.moved) {
      const pose = restingPose(subject.id)
      // La carte suit le doigt et s'incline un peu dans le sens du mouvement.
      gsap.set(event.currentTarget, { x: pose.x + dx, y: pose.y - 22 + dy, rotation: dx * 0.08, scale: 1.12 })
    }
  }

  const up = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    drag.current = null
    const element = event.currentTarget
    if (!current || current.id !== subject.id) return
    if (!current.moved) {
      // Un simple toucher : le « clic » qui suit s'en occupe (et le clavier aussi).
      gsap.to(element, { ...restingPose(subject.id), scale: 1, duration: seconds(0.25), ease: 'back.out(2)' })
      return
    }
    // Une carte tirée puis lâchée : le « clic » qui suit ne compte pas.
    busy.current.add(subject.id)
    const release = { x: event.clientX, y: event.clientY }
    const photo = photoBox()
    const settle = () =>
      gsap.to(element, {
        ...restingPose(subject.id),
        scale: 1,
        duration: seconds(0.6),
        ease: 'elastic.out(1, 0.55)',
        onComplete: () => {
          busy.current.delete(subject.id)
        },
      })
    if (!photo || chosenIds.has(subject.id)) {
      settle()
      return
    }
    const onPhoto =
      release.x >= photo.left &&
      release.x <= photo.right &&
      release.y >= photo.top &&
      release.y <= photo.bottom
    if (onPhoto) {
      // Posée du doigt : elle se colle exactement là.
      fly(subject, element, release, toPercent(release, photo))
      return
    }
    const velocity = velocityOf(current.samples)
    if (!isThrow(current.startY - release.y, velocity)) {
      settle()
      return
    }
    const at = landing(release, velocity, photo)
    fly(
      subject,
      element,
      { x: photo.left + (photo.width * at.x) / 100, y: photo.top + (photo.height * at.y) / 100 },
      at,
    )
  }

  return (
    // Les gestes sur les cartes ne doivent jamais faire glisser la photo.
    <div ref={container} className="hand" onPointerDown={(event) => event.stopPropagation()}>
      {cards.map((subject, index) => {
        const chosen = chosenIds.has(subject.id)
        return (
          <button
            key={subject.id}
            ref={(element) => {
              if (element) elements.current.set(subject.id, element)
              else elements.current.delete(subject.id)
            }}
            type="button"
            className={['hand-card', chosen && 'chosen', isLightColor(subject.color ?? '') && 'light']
              .filter(Boolean)
              .join(' ')}
            style={{ '--card-color': subject.color ?? '#8D99AE', zIndex: index + 1 } as CSSProperties}
            aria-pressed={chosen}
            aria-label={subject.label}
            onPointerDown={down(subject)}
            onPointerMove={move(subject)}
            onPointerUp={up(subject)}
            onPointerCancel={(event) => {
              drag.current = null
              gsap.to(event.currentTarget, { ...restingPose(subject.id), scale: 1, duration: seconds(0.3) })
            }}
            onClick={(event) => play(subject, event.currentTarget)}
          >
            <span className="hand-card-shine" aria-hidden="true" />
            <span className="hand-emoji" aria-hidden="true">
              {subject.emoji ?? '🏷️'}
            </span>
            <span className="hand-label">{shortLabel(subject.label)}</span>
            {chosen && (
              <span className="hand-check" aria-hidden="true">
                ✓
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
