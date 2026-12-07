import type { ReactNode } from 'react'
import { useFreshVersion, VERSION } from '../lib/version'

/**
 * Le numéro de version, en petit (demande du 07/12), pendant le développement. Quand une plus
 * récente est prête, il devient un bouton qui l'affiche. `children` : le bouton d'essai, à côté.
 */
export function VersionTag({ children }: { children?: ReactNode }) {
  const fresh = useFreshVersion()
  if (!VERSION) return null
  return (
    <div className="version-tag">
      {fresh ? (
        <button type="button" onClick={() => window.location.reload()}>
          {VERSION} · Mettre à jour
        </button>
      ) : (
        <>
          {VERSION}
          {children}
        </>
      )}
    </div>
  )
}
