import { useSortable } from '@dnd-kit/react/sortable'
import type { CSSProperties } from 'react'
import type { WheelNode } from '../../../shared/wheelConfig'
import { Emoji } from '../../ui/Emoji'

/** Ce qu'une ligne affiche d'une case de la roue. */
export type RowLook = {
  emoji: string
  label: string
  detail: string
  color: string
  /** Sujet ou étiquette qui n'existe plus (supprimé, masqué) : la case ne s'affiche pas. */
  missing?: boolean
}

/**
 * Une case de la roue dans la liste de « Ma roue » : la poignée ⠿ la fait glisser (le reste
 * de la ligne laisse défiler la page), toucher un dossier l'ouvre, « ⋯ » donne les actions.
 */
export function NodeRow({
  id,
  index,
  node,
  look,
  onOpen,
  onActions,
}: {
  id: string
  index: number
  node: WheelNode
  look: RowLook
  onOpen: (() => void) | null
  onActions: () => void
}) {
  const { ref, handleRef, isDragging } = useSortable({ id, index })
  const style = { '--tag-color': look.color } as CSSProperties
  const className = ['wheel-row', isDragging && 'dragging', look.missing && 'missing']
    .filter(Boolean)
    .join(' ')
  const body = (
    <>
      <span className="wheel-row-index" aria-hidden="true">
        {index + 1}
      </span>
      <span className="tag-dot" aria-hidden="true">
        <Emoji char={look.emoji} />
      </span>
      <span className="wheel-row-name">
        {look.label}
        <small>{look.detail}</small>
      </span>
    </>
  )
  return (
    <li ref={ref} className={className} style={style} data-type={node.type}>
      <button type="button" ref={handleRef} className="wheel-handle" aria-label={`Déplacer ${look.label}`}>
        ⠿
      </button>
      {onOpen ? (
        <button type="button" className="wheel-row-main" onClick={onOpen}>
          {body}
          <span className="wheel-row-chevron" aria-hidden="true">
            ›
          </span>
        </button>
      ) : (
        <span className="wheel-row-main">{body}</span>
      )}
      <button
        type="button"
        className="wheel-row-more"
        onClick={onActions}
        aria-label={`Actions pour ${look.label}`}
      >
        ⋯
      </button>
    </li>
  )
}
