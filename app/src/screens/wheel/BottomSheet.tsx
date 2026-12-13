import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTopShade } from '../../lib/usePageColor'

/**
 * Feuille qui monte du bas (écran « Ma roue ») : ajouter, actions, déplacer, modifier.
 * Rendue dans <body>, comme le grand arc : l'écran de tri est en `position: fixed`, ce qui
 * enfermerait la feuille sous l'arc quel que soit son z-index.
 */
export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  // Le voile de .wheel-sheet-backdrop : rgb(0 0 0 / 0.55).
  useTopShade('#000', 55)
  return createPortal(
    <div className="wheel-sheet-layer">
      <button type="button" className="wheel-sheet-backdrop" onClick={onClose} aria-label="Fermer" />
      <div className="wheel-sheet" role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="sort-back" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>
        <div className="wheel-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
