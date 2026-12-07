import { EmojiPicker, type EmojiPickerListEmojiProps } from 'frimousse'
import { type CSSProperties, useState } from 'react'
import type { TagKind } from '../../../shared/constants'
import { useBallStyle } from '../../lib/useBallStyle'
import { Emoji } from '../../ui/Emoji'
import { COLORS } from './FolderForm'

export type CustomKind = Exclude<TagKind, 'subject'>

export type CustomFields = {
  label: string
  emoji: string
  color: string
  kind: CustomKind
}

/** Chaque emoji du sélecteur, dessiné en 3D comme dans la roue. */
function PickerEmoji({ emoji, ...props }: EmojiPickerListEmojiProps) {
  return (
    <button type="button" {...props} className="picker-emoji" data-active={emoji.isActive || undefined}>
      <Emoji char={emoji.emoji} />
    </button>
  )
}

/** L'icône quand on n'en choisit pas : la petite étiquette. */
export const DEFAULT_CUSTOM_EMOJI = '🏷️'

/** Icônes proposées d'emblée : ce qu'on photographie en safari, et ce qui gâche une photo. */
const SUGGESTED = [
  '🏷️',
  '⭐',
  '❤️',
  '🚧',
  '🚙',
  '🏕️',
  '🌅',
  '🌄',
  '🌙',
  '🌫️',
  '🌧️',
  '🔥',
  '💧',
  '🌊',
  '⛰️',
  '🌳',
  '🌿',
  '🌸',
  '🐾',
  '🪶',
  '🦴',
  '🍽️',
  '📷',
  '🎉',
]

const KINDS: { kind: CustomKind; label: string; hint: string }[] = [
  { kind: 'free', label: 'Libre', hint: 'tout le reste' },
  { kind: 'mood', label: 'Ambiance', hint: 'lumière, brume…' },
  { kind: 'defect', label: 'Défaut', hint: 'retire l’Expo' },
]

/**
 * Créer ou modifier une catégorie perso (retour du 06/12) : son nom, son icône (l'étiquette
 * par défaut, une icône proposée, ou n'importe quel emoji avec la recherche), sa couleur.
 */
export function CustomCaseForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<CustomFields>
  submitLabel: string
  onSubmit: (fields: CustomFields) => Promise<void> | void
  onCancel: () => void
}) {
  const [label, setLabel] = useState(initial?.label ?? '')
  const [emoji, setEmoji] = useState(initial?.emoji ?? DEFAULT_CUSTOM_EMOJI)
  const [color, setColor] = useState(initial?.color ?? '#9D7BD8')
  const [kind, setKind] = useState<CustomKind>(initial?.kind ?? 'free')
  const [browsing, setBrowsing] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const name = label.trim()
    if (!name || busy) return
    setBusy(true)
    try {
      await onSubmit({ label: name, emoji, color, kind })
    } finally {
      setBusy(false)
    }
  }

  const ball = useBallStyle()
  return (
    <form
      className="wheel-form custom-form"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="custom-preview" style={{ '--item-color': color } as CSSProperties}>
        <span className={`fan-bubble ball ball-${ball}`}>
          <Emoji char={emoji} className="fan-emoji" />
        </span>
        <input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Nom (ex. Coucher de soleil)"
          aria-label="Nom"
          maxLength={40}
          enterKeyHint="done"
        />
      </div>

      <h3 className="custom-title">Icône</h3>
      {browsing ? (
        <EmojiPicker.Root
          className="custom-picker"
          locale="fr"
          columns={8}
          onEmojiSelect={(picked) => {
            setEmoji(picked.emoji)
            setBrowsing(false)
          }}
        >
          <EmojiPicker.Search placeholder="Chercher (lion, soleil, voiture…)" autoFocus={false} />
          <EmojiPicker.Viewport className="custom-picker-viewport">
            <EmojiPicker.Loading>Chargement des icônes…</EmojiPicker.Loading>
            <EmojiPicker.Empty>Aucune icône trouvée.</EmojiPicker.Empty>
            <EmojiPicker.List components={{ Emoji: PickerEmoji }} />
          </EmojiPicker.Viewport>
        </EmojiPicker.Root>
      ) : (
        <div className="custom-icons" role="radiogroup" aria-label="Icône">
          {(SUGGESTED.includes(emoji) ? SUGGESTED : [emoji, ...SUGGESTED.slice(0, -1)]).map((value) => (
            // biome-ignore lint/a11y/useSemanticElements: grille d'icônes, plus simple en boutons
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={value === emoji}
              className={value === emoji ? 'custom-icon chosen' : 'custom-icon'}
              onClick={() => setEmoji(value)}
            >
              <Emoji char={value} />
            </button>
          ))}
          <button type="button" className="custom-icon more" onClick={() => setBrowsing(true)}>
            Toutes…
          </button>
        </div>
      )}
      {browsing && (
        <button type="button" className="sort-link custom-back" onClick={() => setBrowsing(false)}>
          ‹ Icônes proposées
        </button>
      )}

      <h3 className="custom-title">Couleur</h3>
      <div className="wheel-colors" role="radiogroup" aria-label="Couleur">
        {COLORS.map((value) => (
          // biome-ignore lint/a11y/useSemanticElements: pastilles de couleur, plus simples en boutons
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === color}
            aria-label={value}
            className={value === color ? 'wheel-color chosen' : 'wheel-color'}
            style={{ background: value }}
            onClick={() => setColor(value)}
          />
        ))}
      </div>

      <h3 className="custom-title">Sorte</h3>
      <div className="create-kinds">
        {KINDS.map((option) => (
          <button
            key={option.kind}
            type="button"
            className={kind === option.kind ? 'create-kind on' : 'create-kind'}
            aria-pressed={kind === option.kind}
            onClick={() => setKind(option.kind)}
          >
            {option.label}
            <small>{option.hint}</small>
          </button>
        ))}
      </div>

      <div className="wheel-form-actions">
        <button type="button" className="sort-link" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="primary" disabled={busy || !label.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
