import type { CSSProperties } from 'react'
import { CATEGORIES, type CategoryId } from '../../../shared/catalog'
import { Emoji } from '../../ui/Emoji'

/**
 * Photo gardée sans aucun sujet (ticket n°30) : la catégorie ne peut pas se deviner, on la
 * demande d'un tap. Avec un sujet, elle vient de lui et cette fenêtre ne s'ouvre jamais.
 */
export function CategorySheet({
  loved = false,
  onPick,
  onClose,
}: {
  /** « Waouh » vient d'être validé : on le redit, il n'est pas perdu. */
  loved?: boolean
  onPick: (category: CategoryId) => void
  onClose: () => void
}) {
  return (
    <div className="category-sheet" role="dialog" aria-label="Thème de la photo">
      <div className="category-sheet-panel glass">
        {loved && (
          <p className="category-sheet-loved">
            <Emoji char="😍" /> C'est un Waouh !
          </p>
        )}
        <p className="sort-question">Aucun tag : qu'est-ce qu'on voit ?</p>
        <div className="choice-grid">
          {CATEGORIES.map((category, index) => (
            <button
              key={category.id}
              type="button"
              className="choice-button"
              style={{ '--choice-color': category.color } as CSSProperties}
              onClick={() => onPick(category.id)}
              aria-keyshortcuts={String(index + 1)}
            >
              <span className="choice-emoji" aria-hidden="true">
                <Emoji char={category.emoji} />
              </span>
              <span className="choice-label">{category.label}</span>
            </button>
          ))}
        </div>
        <button type="button" className="sort-link" onClick={onClose}>
          Annuler
        </button>
      </div>
    </div>
  )
}
