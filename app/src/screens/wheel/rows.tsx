import type { CSSProperties, ReactNode } from 'react'
import { useBallStyle } from '../../lib/useBallStyle'
import { Emoji } from '../../ui/Emoji'
import { ChevronRightIcon, MinusIcon, PlusIcon } from '../settings/SettingsIcons'
import { FolderDeco } from '../sort/FolderDeco'

/** Les lignes communes au panneau d'ajout et à « Dossiers et tags », sur le modèle des Réglages. */

export function Group({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      {title && <h3 className="settings-group-title">{title}</h3>}
      <div className="settings-list">{children}</div>
      {footer && <p className="settings-footer">{footer}</p>}
    </section>
  )
}

/** La bulle de la roue en miniature, devant sa ligne (décorée pour un dossier). */
export function Ball({ emoji, color, folder }: { emoji: string; color: string; folder?: boolean }) {
  const ball = useBallStyle()
  if (folder) {
    return (
      <span
        className="settings-icon add-ball is-folder"
        style={{ '--item-color': color } as CSSProperties}
        aria-hidden="true"
      >
        <FolderDeco part="back" />
        <span className={`folder-ball ball ball-${ball}`}>
          <Emoji char={emoji} className="fan-emoji" />
        </span>
        <FolderDeco part="front" />
      </span>
    )
  }
  return (
    <span
      className={`settings-icon add-ball ball ball-${ball}`}
      style={{ '--item-color': color } as CSSProperties}
      aria-hidden="true"
    >
      <Emoji char={emoji} className="fan-emoji" />
    </span>
  )
}

/** « − » rouge : sur la roue, l'enlever. « + » vert : pas là, l'ajouter. */
export function Mark({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={on ? 'add-mark is-remove' : 'add-mark'}
      aria-label={on ? `Enlever ${label}` : `Ajouter ${label}`}
      onClick={onClick}
    >
      {on ? <MinusIcon size={18} /> : <PlusIcon size={18} />}
    </button>
  )
}

export function MenuRow({
  icon,
  tone,
  ball,
  label,
  detail,
  chevron,
  disabled,
  onClick,
}: {
  icon?: ReactNode
  tone?: 'green' | 'blue' | 'gray' | 'red'
  /** Un dossier à ouvrir. */
  ball?: { emoji: string; color: string }
  label: string
  detail?: string
  chevron?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className="settings-row is-button" disabled={disabled} onClick={onClick}>
      {ball ? (
        <Ball emoji={ball.emoji} color={ball.color} folder />
      ) : (
        <span className={`settings-icon is-${tone}`} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="settings-text">
        <span className="settings-label">{label}</span>
        {detail && <span className="settings-detail">{detail}</span>}
      </span>
      {chevron && <Chevron />}
    </button>
  )
}

export function Chevron() {
  return (
    <span className="settings-chevron" aria-hidden="true">
      <ChevronRightIcon size={18} />
    </span>
  )
}
