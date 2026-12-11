import type { ReactNode } from 'react'
import { useFreshVersion, VERSION } from '../lib/version'

/**
 * Le numéro de version, pendant le développement (demande du 07/12). Quand une plus récente est
 * prête, il devient un bouton qui l'affiche. `children` : le bouton du mode test, qui montre
 * lui-même le numéro (demande du 11/12) ; sans lui, le numéro seul.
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
        (children ?? VERSION)
      )}
    </div>
  )
}
