import { type CSSProperties, type PointerEvent as ReactPointerEvent, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Category } from '../../../shared/catalog'
import { capturePointer } from '../../lib/swipe'
import { AddPanel, type Chip, type PanelPage } from './AddPanel'

/** Hauteurs de la feuille, en part de l'écran. */
const OPEN = 0.6
const FULL = 0.9
/** Tirée de plus que ça (px), la feuille change de hauteur ou se ferme. */
const PULL = 60

/**
 * Le panneau d'ajout en feuille, par-dessus la roue qu'on modifie pendant le tri (retour du
 * 07/12) : le même que dans « Ma roue ». On la tire vers le haut pour l'agrandir, vers le bas
 * pour la fermer.
 */
export function AddSheet({
  title,
  tags,
  groups,
  others,
  canAddFolder,
  onAdd,
  onNewTag,
  onNewFolder,
  onClose,
}: {
  title: string
  tags: Chip[]
  groups: { category: Category; chips: Chip[] }[]
  others: Chip[]
  canAddFolder: boolean
  onAdd: (chip: Chip) => void
  onNewTag: () => void
  onNewFolder: () => void
  onClose: () => void
}) {
  const [page, setPage] = useState<PanelPage>('root')
  const [expanded, setExpanded] = useState(false)
  const [pull, setPull] = useState<number | null>(null)
  const start = useRef<number | null>(null)

  const settle = (dy: number) => {
    start.current = null
    setPull(null)
    if (dy > PULL) {
      if (expanded && dy < window.innerHeight * 0.4) setExpanded(false)
      else onClose()
    } else if (dy < -PULL) setExpanded(true)
    else if (Math.abs(dy) < 5) setExpanded(!expanded)
  }

  return createPortal(
    <div className="add-sheet-layer">
      <button type="button" className="add-sheet-out" aria-label="Fermer" onClick={onClose} />
      <section
        className={pull === null ? 'wheel-tray add-sheet' : 'wheel-tray add-sheet pulling'}
        style={
          {
            '--sheet-h': `${(expanded ? FULL : OPEN) * 100}dvh`,
            '--pull': `${pull ?? 0}px`,
          } as CSSProperties
        }
        role="dialog"
        aria-label={title}
      >
        <AddPanel
          page={page}
          onPage={setPage}
          title={title}
          expanded={expanded}
          grabHandlers={{
            onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
              capturePointer(event)
              start.current = event.clientY
            },
            onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
              if (start.current !== null) setPull(event.clientY - start.current)
            },
            onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
              if (start.current !== null) settle(event.clientY - start.current)
            },
            onPointerCancel: () => {
              start.current = null
              setPull(null)
            },
          }}
          tags={tags}
          groups={groups}
          others={others}
          chipHandlers={(chip) => ({ onClick: () => onAdd(chip) })}
          canAddFolder={canAddFolder}
          onNewTag={onNewTag}
          onNewFolder={onNewFolder}
          onSearch={() => setExpanded(true)}
        />
      </section>
    </div>,
    document.body,
  )
}
