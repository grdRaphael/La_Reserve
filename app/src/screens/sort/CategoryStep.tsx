import type { CSSProperties } from 'react'
import { CATEGORIES, type Category, type CategoryId } from '../../../shared/catalog'

/** Étape 1 (ticket n°17) : la catégorie, en un tap parmi 6 grosses cibles au pouce. */
export function CategoryStep({
  disabled,
  onPick,
  onReject,
}: {
  disabled: boolean
  onPick: (category: CategoryId, button: HTMLElement) => void
  onReject: () => void
}) {
  return (
    <>
      <p className="sort-question">Qu'est-ce qu'on voit ?</p>
      <div className="choice-grid">
        {CATEGORIES.map((category, index) => (
          <CategoryButton
            key={category.id}
            category={category}
            shortcut={index + 1}
            disabled={disabled}
            onPick={(button) => onPick(category.id, button)}
          />
        ))}
      </div>
      <button type="button" className="sort-link" onClick={onReject} disabled={disabled}>
        Écarter cette photo
      </button>
    </>
  )
}

function CategoryButton({
  category,
  shortcut,
  disabled,
  onPick,
}: {
  category: Category
  shortcut: number
  disabled: boolean
  onPick: (button: HTMLElement) => void
}) {
  return (
    <button
      type="button"
      className="choice-button"
      style={{ '--choice-color': category.color } as CSSProperties}
      onClick={(event) => onPick(event.currentTarget)}
      disabled={disabled}
      aria-keyshortcuts={String(shortcut)}
    >
      <span className="choice-emoji" aria-hidden="true">
        {category.emoji}
      </span>
      <span className="choice-label">{category.label}</span>
    </button>
  )
}
