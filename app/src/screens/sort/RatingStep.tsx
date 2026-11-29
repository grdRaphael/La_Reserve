import type { ReactNode } from 'react'
import { LOVE_LEVELS, SHARPNESS_LEVELS } from '../../lib/sortFlow'

/**
 * Étape 3 (ticket n°19) : l'appréciation, sur deux axes séparés. L'émotion (coup de cœur)
 * et la technique (netteté) : une photo un peu floue mais avec « un truc » garde sa place.
 * Deux taps, dans n'importe quel ordre, et la photo est terminée.
 */
export function RatingStep({
  love,
  sharpness,
  onLove,
  onSharpness,
  onZoom,
  onBack,
  backLabel,
  children,
}: {
  love: number | null
  sharpness: number | null
  onLove: (value: number, button: HTMLElement) => void
  onSharpness: (value: number, button: HTMLElement) => void
  onZoom: () => void
  onBack: () => void
  backLabel: string
  /** Emplacement des usages proposés (ticket n°20). */
  children?: ReactNode
}) {
  return (
    <>
      <p className="sort-question">Elle te plaît ?</p>
      <fieldset className="rating-row love">
        <legend className="sr-only">Coup de cœur</legend>
        {LOVE_LEVELS.map((level) => (
          <button
            key={level.value}
            type="button"
            aria-pressed={love === level.value}
            className={love === level.value ? 'rating-button selected' : 'rating-button'}
            onClick={(event) => onLove(level.value, event.currentTarget)}
          >
            <span className="rating-emoji" aria-hidden="true">
              {level.emoji}
            </span>
            {level.label}
          </button>
        ))}
      </fieldset>
      <fieldset className="rating-row sharpness">
        <legend className="sr-only">Netteté</legend>
        {SHARPNESS_LEVELS.map((level) => (
          <button
            key={level.value}
            type="button"
            aria-pressed={sharpness === level.value}
            className={sharpness === level.value ? 'rating-button selected' : 'rating-button'}
            onClick={(event) => onSharpness(level.value, event.currentTarget)}
          >
            {level.label}
          </button>
        ))}
      </fieldset>
      {children}
      <div className="step-nav">
        <button type="button" className="sort-link" onClick={onBack}>
          ← {backLabel}
        </button>
        <button type="button" className="sort-link" onClick={onZoom}>
          🔍 Voir en grand
        </button>
      </div>
    </>
  )
}
