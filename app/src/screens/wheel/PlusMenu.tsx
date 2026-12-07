import { FolderPlusIcon, PlusIcon, TagIcon } from '../settings/SettingsIcons'

/** Le petit menu du « + », comme celui de l'écran d'accueil de l'iPhone (retour du 07/12). */
export function PlusMenu({
  onAdd,
  onFolder,
  onTag,
  onClose,
}: {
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
  return (
    <>
      <button type="button" className="plus-out" aria-label="Fermer le menu" onClick={onClose} />
      <div className="plus-menu" role="menu">
        {onAdd && item('Ajouter', <PlusIcon size={22} />, onAdd)}
        {onFolder && item('Créer un dossier', <FolderPlusIcon size={22} />, onFolder)}
        {item('Créer un tag', <TagIcon size={22} />, onTag)}
      </div>
    </>
  )
}
