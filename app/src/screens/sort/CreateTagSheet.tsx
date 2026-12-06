import { useEffect, useRef, useState } from 'react'
import type { TagKind } from '../../../shared/constants'

const NEW_TAG_KINDS: { kind: Exclude<TagKind, 'subject'>; label: string; hint: string }[] = [
  { kind: 'defect', label: 'Défaut', hint: 'barrière, reflet… (retire l’Expo)' },
  { kind: 'mood', label: 'Ambiance', hint: 'lumière dorée, brume…' },
  { kind: 'free', label: 'Libre', hint: 'tout le reste' },
]

/** Créer un tag en quelques secondes, sans quitter la photo : nom + type, et c'est posé. */
export function CreateTagSheet({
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
