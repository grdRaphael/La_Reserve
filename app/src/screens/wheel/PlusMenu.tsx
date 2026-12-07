import type { CSSProperties } from 'react'
import type { Offset } from '../../lib/wheel'
import { FolderPlusIcon, ListIcon, TagIcon } from '../settings/SettingsIcons'

/** Le petit menu du « + », comme celui de l'écran d'accueil de l'iPhone (retour du 07/12). */
/** Largeur du menu et hauteur d'une ligne (voir .plus-menu). */
const WIDTH = 232
const ROW = 52

export function PlusMenu({
  at,
  bubble,
  onAdd,
  onFolder,
  onTag,
  onClose,
}: {
  /** La bulle « + » : le menu s'ouvre à côté, vers le milieu de l'écran. */
  at: Offset
  bubble: number
  /** Absents : pas possible ici (« Mes tags », ou un dossier trop profond). */
  onAdd?: () => void
  onFolder?: () => void
  onTag: () => void
  onClose: () => void
}) {
  const item = (label: string, icon: React.ReactNode, action: () => void) => (
    <button
      type="button"
      role="menuitem"
      className="plus-item"
      onClick={() => {
        onClose()
        action()
      }}
    >
      {icon}
      {label}
    </button>
  )
  const rows = 1 + Number(onAdd !== undefined) + Number(onFolder !== undefined)
  const height = rows * ROW + 16
  const onLeft = at.x > window.innerWidth / 2
  const left = onLeft ? at.x - bubble / 2 - 10 - WIDTH : at.x + bubble / 2 + 10
  const place = {
    left: Math.max(12, Math.min(left, window.innerWidth - WIDTH - 12)),
    top: Math.max(60, Math.min(at.y - height / 2, window.innerHeight - height - 24)),
    width: WIDTH,
    transformOrigin: onLeft ? '100% 50%' : '0% 50%',
  } satisfies CSSProperties
  return (
    <>
      <button type="button" className="plus-out" aria-label="Fermer le menu" onClick={onClose} />
      <div className="plus-menu" style={place} role="menu">
        {onAdd && item('Choisir dans la liste', <ListIcon size={22} />, onAdd)}
        {onFolder && item('Créer un dossier', <FolderPlusIcon size={22} />, onFolder)}
        {item('Créer un tag', <TagIcon size={22} />, onTag)}
      </div>
    </>
  )
}
