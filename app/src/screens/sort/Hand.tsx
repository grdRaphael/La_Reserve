import { type CSSProperties, type PointerEvent as ReactPointerEvent, useRef, useState } from 'react'
import type { ChosenSubject } from '../../lib/sortFlow'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer, TAP_DISTANCE } from '../../lib/swipe'

/** Nombre de cartes en main, plus la carte « Autre… ». */
export const HAND_SIZE = 4

/**
 * Les cartes de la main (ticket n°30), sur l'idée de Clash Royale : seulement les 4 sujets
 * les plus probables pour cette photo (dossier, rafale, derniers choix). Un tap pose ou
 * retire le sujet ; on peut aussi glisser la carte sur la photo pour la tamponner. Un sujet
 * trouvé par « Autre… » prend la place de la dernière carte.
 */
export function cardsInHand(suggestions: SubjectOption[], all: SubjectOption[], chosenIds: Set<string>) {
  const extra = all.filter(
    (subject) => chosenIds.has(subject.id) && !suggestions.some((s) => s.id === subject.id),
  )
  const kept = suggestions.slice(0, Math.max(0, HAND_SIZE - extra.length))
  return [...kept, ...extra]
}

type Drag = { subject: SubjectOption; x: number; y: number; startX: number; startY: number; moved: boolean }

export function Hand({
  cards,
  chosenIds,
  onToggle,
  onSearch,
}: {
  cards: SubjectOption[]
  chosenIds: Set<string>
  onToggle: (subject: SubjectOption, via: ChosenSubject['via'], element: HTMLElement | null) => void
  onSearch: () => void
}) {
  const [drag, setDrag] = useState<Drag | null>(null)
  /** Un glissement de carte vient de finir : le « clic » qui suit ne compte pas. */
  const justDragged = useRef(false)

  const start = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    capturePointer(event)
    setDrag({
      subject,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    })
  }
  const move = (event: ReactPointerEvent<HTMLButtonElement>) => {
    setDrag((current) => {
      if (!current) return current
      const moved =
        current.moved ||
        Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > TAP_DISTANCE
      return { ...current, x: event.clientX, y: event.clientY, moved }
    })
  }
  const end = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag
    setDrag(null)
    if (!current?.moved) return
    justDragged.current = true
    // Lâchée sur la photo : le sujet est tamponné (s'il ne l'était pas déjà).
    const photo = document.querySelector('.sort-card.on-top')?.getBoundingClientRect()
    const onPhoto =
      photo &&
      event.clientX >= photo.left &&
      event.clientX <= photo.right &&
      event.clientY >= photo.top &&
      event.clientY <= photo.bottom
    if (onPhoto && !chosenIds.has(current.subject.id)) onToggle(current.subject, 'suggestion', null)
  }

  return (
    // Les gestes sur les cartes ne doivent jamais faire glisser la photo.
    <div className="hand" onPointerDown={(event) => event.stopPropagation()}>
      {cards.map((subject) => {
        const chosen = chosenIds.has(subject.id)
        const lifted = drag?.moved && drag.subject.id === subject.id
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
      <button type="button" className="hand-card other" onClick={onSearch}>
        <span className="hand-emoji" aria-hidden="true">
          🔎
        </span>
        <span className="hand-label">Autre…</span>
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
    </div>
  )
}
