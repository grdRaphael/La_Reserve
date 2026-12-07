import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { iconColor } from '../../lib/iconColor'
import { useBallStyle } from '../../lib/useBallStyle'
import { Emoji } from '../../ui/Emoji'
import { PencilIcon } from '../settings/SettingsIcons'
import { FolderDeco } from '../sort/FolderDeco'
import { IconPicker } from './IconPicker'

/** Ce qu'on choisit d'une bulle : la couleur suit l'icône. */
export type BubbleFields = { label: string; emoji: string; color: string }

/**
 * La fiche d'un dossier ou d'un tag (retour du 07/12) : son icône et son nom, rien d'autre.
 * Toucher l'icône ouvre la bibliothèque. OK (ou un toucher à côté) enregistre.
 */
export function BubbleSheet({
  title,
  initial,
  placeholder,
  maxLength,
  folder = false,
  onPreview,
  onDone,
  onCancel,
}: {
  title: string
  initial: BubbleFields
  /** Le nom donné si on n'en écrit pas. */
  placeholder: string
  maxLength: number
  folder?: boolean
  /** À chaque changement : la bulle sur la roue suit. */
  onPreview?: (fields: BubbleFields) => void
  onDone: (fields: BubbleFields) => Promise<void> | void
  onCancel: () => void
}) {
  const [fields, setFields] = useState(initial)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  const ball = useBallStyle()

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const preview = useRef(onPreview)
  preview.current = onPreview
  useEffect(() => {
    preview.current?.({ ...fields, label: fields.label.trim() || placeholder })
  }, [fields, placeholder])

  const pick = async (emoji: string) => {
    setPicking(false)
    setFields((previous) => ({ ...previous, emoji }))
    const color = await iconColor(emoji)
    if (alive.current) setFields((previous) => (previous.emoji === emoji ? { ...previous, color } : previous))
  }

  const done = async () => {
    if (busy) return
    setBusy(true)
    try {
      await onDone({ ...fields, label: fields.label.trim() || placeholder })
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  return createPortal(
    <div className="add-sheet-layer bubble-layer">
      <button type="button" className="add-sheet-out" aria-label="Enregistrer" onClick={() => void done()} />
      <form
        className={picking ? 'bubble-sheet picking' : 'bubble-sheet'}
        aria-label={title}
        onSubmit={(event) => {
          event.preventDefault()
          void done()
        }}
      >
        <header className="bubble-bar">
          <button type="button" className="bubble-cancel" onClick={onCancel}>
            Annuler
          </button>
          <h2>{title}</h2>
          <button type="submit" className="bubble-ok" disabled={busy}>
            OK
          </button>
        </header>
        <div className="bubble-main">
          <button
            type="button"
            className="bubble-icon"
            style={{ '--item-color': fields.color } as CSSProperties}
            aria-label="Changer l'icône"
            aria-expanded={picking}
            onClick={() => setPicking(!picking)}
          >
            {folder && <FolderDeco part="back" />}
            <span className={`bubble-ball ball ball-${ball}`}>
              <Emoji char={fields.emoji} className="fan-emoji" />
            </span>
            {folder && <FolderDeco part="front" />}
            <span className="bubble-pencil" aria-hidden="true">
              <PencilIcon size={15} />
            </span>
          </button>
          <input
            className="bubble-name"
            value={fields.label}
            onChange={(event) => setFields({ ...fields, label: event.target.value })}
            onFocus={() => setPicking(false)}
            placeholder={placeholder}
            aria-label="Nom"
            maxLength={maxLength}
            enterKeyHint="done"
            autoComplete="off"
          />
        </div>
        {picking && <IconPicker onPick={(emoji) => void pick(emoji)} />}
      </form>
    </div>,
    document.body,
  )
}
