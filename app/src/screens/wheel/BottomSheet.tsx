import type { ReactNode } from 'react'

/** Feuille qui monte du bas (écran « Ma roue ») : ajouter, actions, déplacer, modifier. */
export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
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
    </div>
  )
}
