import { type CSSProperties, useState } from 'react'
import { CATEGORIES, type CategoryId } from '../../../shared/catalog'
import type { WheelFolder } from '../../../shared/wheelConfig'

/** Couleurs proposées pour un dossier (celles des catégories et des familles de la roue). */
export const COLORS = [
  '#E9A23B',
  '#F2A93B',
  '#D9822B',
  '#E76F51',
  '#FF8FAB',
  '#9D7BD8',
  '#6D597A',
  '#4D908E',
  '#4C956C',
  '#2A9D8F',
  '#5C677D',
  '#8B5E3C',
  '#9C6644',
  '#8D99AE',
]

export type FolderFields = Pick<WheelFolder, 'label' | 'emoji' | 'color' | 'category' | 'collects'>

/** Le premier emoji (ou caractère) tapé : une case n'en montre qu'un. */
function firstSymbol(text: string): string {
  const segmenter = new Intl.Segmenter('fr', { granularity: 'grapheme' })
  for (const { segment } of segmenter.segment(text.trim())) return segment
  return ''
}

/**
 * Créer ou modifier un dossier : nom, emoji, couleur, et s'il correspond à une catégorie
 * (vide, il choisit alors la catégorie ; il peut aussi recevoir ses nouveaux sujets).
 */
export function FolderForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FolderFields
  submitLabel: string
  onSubmit: (fields: FolderFields) => void
  onCancel: () => void
}) {
  const [label, setLabel] = useState(initial.label)
  const [emoji, setEmoji] = useState(initial.emoji)
  const [color, setColor] = useState(initial.color)
  const [category, setCategory] = useState<CategoryId | ''>(initial.category ?? '')
  const [collects, setCollects] = useState(initial.collects !== undefined)

  return (
    <form
      className="wheel-form"
      onSubmit={(event) => {
        event.preventDefault()
        const name = label.trim()
        if (!name) return
        onSubmit({
          label: name,
          emoji: emoji || '📁',
          color,
          category: category || undefined,
          collects: category && collects ? category : undefined,
        })
      }}
    >
      <div className="wheel-form-line">
        <input
          className="wheel-emoji-input"
          value={emoji}
          onChange={(event) => setEmoji(firstSymbol(event.target.value))}
          aria-label="Emoji du dossier"
          placeholder="📁"
          style={{ '--tag-color': color } as CSSProperties}
        />
        <input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Nom du dossier"
          aria-label="Nom du dossier"
          maxLength={30}
          enterKeyHint="done"
        />
      </div>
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
      <label className="wheel-field">
        Catégorie des photos
        <select value={category} onChange={(event) => setCategory(event.target.value as CategoryId | '')}>
          <option value="">Aucune (simple dossier)</option>
          {CATEGORIES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.emoji} {item.label}
            </option>
          ))}
        </select>
      </label>
      {category && (
        <label className="wheel-check">
          <input type="checkbox" checked={collects} onChange={(event) => setCollects(event.target.checked)} />
          Les nouveaux sujets de cette catégorie arrivent ici
        </label>
      )}
      <div className="wheel-form-actions">
        <button type="button" className="sort-link" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="primary" disabled={!label.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
