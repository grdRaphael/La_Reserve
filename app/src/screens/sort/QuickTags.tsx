import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { TagDto } from '../../../shared/api'
import type { TagKind } from '../../../shared/constants'

const COLLAPSED_KEY = 'reserve:quick-tags-collapsed'

const NEW_TAG_KINDS: { kind: Exclude<TagKind, 'subject'>; label: string; hint: string }[] = [
  { kind: 'defect', label: 'Défaut', hint: 'barrière, reflet… (retire l’Expo)' },
  { kind: 'mood', label: 'Ambiance', hint: 'lumière dorée, brume…' },
  { kind: 'free', label: 'Libre', hint: 'tout le reste' },
]

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Tags rapides sur la photo (ticket n°23) : une rangée de puces discrètes en haut à
 * droite. Pleines = posées sur la photo ; en contour = récentes ou fréquentes. Un tap pose
 * ou retire le tag ; la rangée défile au doigt ; « + » crée un tag (ticket n°21) ;
 * 🏷️ replie les puces pour voir toute la photo.
 */
export function QuickTags({
  tags,
  appliedIds,
  onToggle,
  onCreate,
}: {
  tags: TagDto[]
  appliedIds: string[]
  onToggle: (tag: TagDto) => void
  onCreate: (label: string, kind: Exclude<TagKind, 'subject'>) => Promise<void>
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [creating, setCreating] = useState(false)

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, value ? '0' : '1')
      } catch {
        // préférence non gardée : sans importance
      }
      return !value
    })
  }

  return (
    // Les gestes sur les puces ne doivent jamais passer à la photo (ni l'écarter).
    <div className="quick-tags" onPointerDown={(event) => event.stopPropagation()}>
      <button
        type="button"
        className="quick-toggle"
        onClick={toggleCollapsed}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Afficher les tags rapides' : 'Replier les tags rapides'}
      >
        🏷️{collapsed && appliedIds.length > 0 ? ` ${appliedIds.length}` : ''}
      </button>
      {!collapsed && (
        <div className="quick-row">
          {tags.map((tag) => {
            const applied = appliedIds.includes(tag.id)
            return (
              <button
                key={tag.id}
                type="button"
                className={applied ? 'quick-chip on' : 'quick-chip'}
                style={{ '--chip-color': tag.color ?? '#8D99AE' } as CSSProperties}
                aria-pressed={applied}
                onClick={() => onToggle(tag)}
              >
                {tag.emoji ? `${tag.emoji} ` : ''}
                {tag.label}
              </button>
            )
          })}
          <button
            type="button"
            className="quick-chip add"
            onClick={() => setCreating(true)}
            aria-label="Créer un tag"
          >
            ＋
          </button>
        </div>
      )}
      {creating && <CreateTagSheet onCreate={onCreate} onClose={() => setCreating(false)} />}
    </div>
  )
}

/** Créer un tag en quelques secondes, sans quitter la photo : nom + type, et c'est posé. */
function CreateTagSheet({
  onCreate,
  onClose,
}: {
  onCreate: (label: string, kind: Exclude<TagKind, 'subject'>) => Promise<void>
  onClose: () => void
}) {
  const [label, setLabel] = useState('')
  const [kind, setKind] = useState<Exclude<TagKind, 'subject'>>('free')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    input.current?.focus()
  }, [])

  const submit = async () => {
    const name = label.trim()
    if (!name) return
    setBusy(true)
    try {
      await onCreate(name, kind)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="create-sheet" role="dialog" aria-label="Créer un tag">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <input
          ref={input}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Nom du tag (ex. Barrière)"
          aria-label="Nom du tag"
          maxLength={40}
          enterKeyHint="done"
        />
        <div className="create-kinds">
          {NEW_TAG_KINDS.map((option) => (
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
        <div className="create-actions">
          <button type="button" className="sort-link" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="step-next" disabled={busy || !label.trim()}>
            Créer et poser
          </button>
        </div>
      </form>
    </div>
  )
}
