import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { ChosenSubject } from '../../lib/sortFlow'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer, TAP_DISTANCE } from '../../lib/swipe'
import { isThrow, landing, type Point, toPercent, velocityOf } from '../../lib/throw'

/** Durée du vol d'une carte lancée. */
const FLIGHT_MS = 260

/** Nombre de cartes en main, plus la carte de la roue. */
export const HAND_SIZE = 4

/** Les 4 sujets probables ; un sujet choisi par la roue prend la place de la dernière carte. */
export function cardsInHand(suggestions: SubjectOption[], all: SubjectOption[], chosenIds: Set<string>) {
  const extra = all.filter(
    (subject) => chosenIds.has(subject.id) && !suggestions.some((s) => s.id === subject.id),
  )
  const kept = suggestions.slice(0, Math.max(0, HAND_SIZE - extra.length))
  return [...kept, ...extra]
}

type Drag = {
  subject: SubjectOption
  x: number
  y: number
  startX: number
  startY: number
  moved: boolean
  samples: { x: number; y: number; t: number }[]
}

type Flight = { subject: SubjectOption; from: Point; to: Point; at: Point }

function photoBox() {
  return document.querySelector('.sort-card.on-top')?.getBoundingClientRect() ?? null
}

/**
 * La main (ticket n°30) : les 4 sujets les plus probables pour la photo (dossier, rafale,
 * derniers choix). On lance une carte vers le haut d'une pichenette (idée de Pokémon GO) :
 * elle vole jusqu'à la photo et s'y colle. On peut aussi la poser du doigt à l'endroit
 * voulu, ou la toucher (elle se colle à une place libre). La carte 🎯 ouvre la roue.
 */
export function Hand({
  cards,
  chosenIds,
  onToggle,
  onWheel,
}: {
  cards: SubjectOption[]
  chosenIds: Set<string>
  onToggle: (
    subject: SubjectOption,
    via: ChosenSubject['via'],
    element: HTMLElement | null,
    at?: { x: number; y: number },
  ) => void
  onWheel: (card: DOMRect) => void
}) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [flight, setFlight] = useState<Flight | null>(null)
  const flying = useRef<HTMLDivElement>(null)
  /** Un glissement de carte vient de finir : le « clic » qui suit ne compte pas. */
  const justDragged = useRef(false)

  // Dernières valeurs, lues à l'atterrissage (le vol ne redémarre pas à chaque affichage).
  const latest = useRef({ chosenIds, onToggle })
  latest.current = { chosenIds, onToggle }

  // Le vol de la carte : de la main jusqu'à son point d'atterrissage, en tournant. La carte
  // se colle au bout du temps de vol, même si le navigateur a sauté des images.
  useEffect(() => {
    if (!flight) return
    const dx = flight.to.x - flight.from.x
    const dy = flight.to.y - flight.from.y
    flying.current?.animate(
      [
        { transform: 'translate(-50%, -50%) rotate(-8deg) scale(1)' },
        { transform: `translate(calc(${dx}px - 50%), calc(${dy}px - 50%)) rotate(340deg) scale(0.7)` },
      ],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'forwards' },
    )
    const timer = setTimeout(() => {
      setFlight(null)
      const { chosenIds: chosen, onToggle: land } = latest.current
      if (!chosen.has(flight.subject.id)) land(flight.subject, 'suggestion', null, flight.at)
    }, FLIGHT_MS)
    return () => clearTimeout(timer)
  }, [flight])

  const start = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    capturePointer(event)
    const point = { x: event.clientX, y: event.clientY, t: performance.now() }
    setDrag({
      subject,
      x: point.x,
      y: point.y,
      startX: point.x,
      startY: point.y,
      moved: false,
      samples: [point],
    })
  }
  const move = (event: ReactPointerEvent<HTMLButtonElement>) => {
    setDrag((current) => {
      if (!current) return current
      const moved =
        current.moved ||
        Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > TAP_DISTANCE
      const samples = [
        ...current.samples,
        { x: event.clientX, y: event.clientY, t: performance.now() },
      ].slice(-8)
      return { ...current, x: event.clientX, y: event.clientY, moved, samples }
    })
  }
  const end = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag
    setDrag(null)
    if (!current?.moved) return
    justDragged.current = true
    const photo = photoBox()
    if (!photo || chosenIds.has(current.subject.id)) return
    const release = { x: event.clientX, y: event.clientY }
    const onPhoto =
      release.x >= photo.left &&
      release.x <= photo.right &&
      release.y >= photo.top &&
      release.y <= photo.bottom
    if (onPhoto) {
      // Posée du doigt : elle se colle exactement là.
      onToggle(current.subject, 'suggestion', null, toPercent(release, photo))
      return
    }
    const velocity = velocityOf(current.samples)
    if (!isThrow(current.startY - release.y, velocity)) return
    const at = landing(release, velocity, photo)
    setFlight({
      subject: current.subject,
      from: release,
      to: { x: photo.left + (photo.width * at.x) / 100, y: photo.top + (photo.height * at.y) / 100 },
      at,
    })
  }

  return (
    // Les gestes sur les cartes ne doivent jamais faire glisser la photo.
    <div className="hand" onPointerDown={(event) => event.stopPropagation()}>
      {cards.map((subject) => {
        const chosen = chosenIds.has(subject.id)
        const lifted = (drag?.moved && drag.subject.id === subject.id) || flight?.subject.id === subject.id
        return (
          <button
            key={subject.id}
            type="button"
            className={['hand-card', chosen && 'chosen', lifted && 'lifted'].filter(Boolean).join(' ')}
            style={{ '--card-color': subject.color ?? '#8D99AE' } as CSSProperties}
            aria-pressed={chosen}
            onPointerDown={start(subject)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={() => setDrag(null)}
            onClick={(event) => {
              if (justDragged.current) {
                justDragged.current = false
                return
              }
              onToggle(subject, 'suggestion', event.currentTarget)
            }}
          >
            <span className="hand-emoji" aria-hidden="true">
              {subject.emoji ?? '🏷️'}
            </span>
            <span className="hand-label">{subject.label}</span>
          </button>
        )
      })}
      <button
        type="button"
        className="hand-card wheel-card"
        onClick={(event) => onWheel(event.currentTarget.getBoundingClientRect())}
      >
        <span className="hand-emoji" aria-hidden="true">
          🎯
        </span>
        <span className="hand-label">La roue</span>
      </button>

      {drag?.moved && (
        <div
          className="hand-ghost"
          aria-hidden="true"
          style={
            {
              '--card-color': drag.subject.color ?? '#8D99AE',
              transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -60%) rotate(-6deg)`,
            } as CSSProperties
          }
        >
          <span className="hand-emoji">{drag.subject.emoji ?? '🏷️'}</span>
          <span className="hand-label">{drag.subject.label}</span>
        </div>
      )}
      {flight && (
        <div
          ref={flying}
          className="hand-ghost flying"
          aria-hidden="true"
          style={
            {
              '--card-color': flight.subject.color ?? '#8D99AE',
              left: flight.from.x,
              top: flight.from.y,
            } as CSSProperties
          }
        >
          <span className="hand-emoji">{flight.subject.emoji ?? '🏷️'}</span>
          <span className="hand-label">{flight.subject.label}</span>
        </div>
      )}
    </div>
  )
}
