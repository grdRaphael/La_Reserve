import { type CSSProperties, useCallback, useEffect, useState } from 'react'
import type { TagDto } from '../../shared/api'
import { isAspectTag } from '../../shared/aspects'
import type { TagKind } from '../../shared/constants'
import { deleteTag, getTags, mergeTag, updateTag } from '../lib/api'
import { Emoji } from '../ui/Emoji'

const KIND_LABELS: Record<TagKind, string> = {
  subject: 'Fournis',
  defect: 'Défauts',
  mood: 'Ambiances',
  free: 'Libres',
}
const KINDS: TagKind[] = ['defect', 'mood', 'free', 'subject']

/**
 * « Mes tags » (ticket n°21) : renommer, changer de type, masquer, fusionner ou
 * supprimer les tags. Toutes les photos concernées suivent. Écran volontairement
 * simple : la refonte visuelle viendra avec le ticket n°38.
 */
export function TagsScreen({ onClose }: { onClose: () => void }) {
  const [tags, setTags] = useState<TagDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(() => {
    getTags(true)
      // Les aspects photo (bague) ne se gèrent pas ici (tickets n°61 et n°62).
      .then(({ tags }) => setTags(tags.filter((tag) => !isAspectTag(tag.id))))
      .catch(() => setError('Impossible de charger les tags. Vérifie la connexion.'))
  }, [])

  useEffect(reload, [reload])

  /** Lance une modification, puis recharge la liste (ou affiche l'erreur). */
  const run = useCallback(
    async (action: () => Promise<unknown>, failure: string) => {
      try {
        await action()
        setError(null)
      } catch {
        setError(failure)
      }
      reload()
    },
    [reload],
  )

  const rename = (tag: TagDto) => {
    const label = window.prompt(`Nouveau nom pour « ${tag.label} »`, tag.label)?.trim()
    if (!label || label === tag.label) return
    void run(() => updateTag(tag.id, { label }), `Un tag « ${label} » existe déjà : fusionne-les plutôt.`)
  }

  const merge = (tag: TagDto) => {
    if (!tags) return
    const others = tags.filter((other) => other.id !== tag.id && other.kind === tag.kind)
    const name = window
      .prompt(
        `Fusionner « ${tag.label} » dans quel tag ? Ses ${tag.photoCount} photo(s) le suivront.\n` +
          others.map((other) => `• ${other.label}`).join('\n'),
      )
      ?.trim()
      .toLowerCase()
    if (!name) return
    const target = others.find((other) => other.label.toLowerCase() === name)
    if (!target) {
      setError(`Aucun tag « ${name} » de ce type.`)
      return
    }
    void run(() => mergeTag(tag.id, target.id), 'La fusion a échoué.')
  }

  const remove = (tag: TagDto) => {
    const message =
      tag.photoCount > 0
        ? `Supprimer « ${tag.label} » ? Il sera retiré de ${tag.photoCount} photo(s) (les photos restent).`
        : `Supprimer « ${tag.label} » ?`
    if (!window.confirm(message)) return
    void run(() => deleteTag(tag.id), 'La suppression a échoué.')
  }

  return (
    <main className="tags-screen">
      <header className="tags-top">
        <button type="button" className="sort-back" onClick={onClose} aria-label="Retour à l'accueil">
          ←
        </button>
        <h1>Tous les tags</h1>
      </header>

      {error && <p className="tags-error">{error}</p>}
      {!tags && !error && <p className="tags-empty">Chargement…</p>}

      {tags &&
        KINDS.map((kind) => {
          const ofKind = tags.filter((tag) => tag.kind === kind)
          if (ofKind.length === 0) return null
          return (
            <section key={kind} className="tags-section">
              <h2>{KIND_LABELS[kind]}</h2>
              <ul>
                {ofKind.map((tag) => (
                  <li key={tag.id} className={tag.hidden ? 'tag-row hidden' : 'tag-row'}>
                    <span
                      className="tag-dot"
                      style={{ '--tag-color': tag.color ?? '#8D99AE' } as CSSProperties}
                      aria-hidden="true"
                    >
                      <Emoji char={tag.emoji} />
                    </span>
                    <span className="tag-name">
                      {tag.label}
                      <small>
                        {tag.photoCount} photo{tag.photoCount > 1 ? 's' : ''}
                        {tag.hidden && ' · masqué'}
                      </small>
                    </span>
                    <span className="tag-actions">
                      <button type="button" onClick={() => rename(tag)}>
                        Renommer
                      </button>
                      <select
                        aria-label={`Type de « ${tag.label} »`}
                        value={tag.kind}
                        onChange={(event) =>
                          void run(
                            () => updateTag(tag.id, { kind: event.target.value as TagKind }),
                            'Un tag de ce nom existe déjà dans ce type.',
                          )
                        }
                      >
                        {KINDS.map((option) => (
                          <option key={option} value={option}>
                            {KIND_LABELS[option]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void run(() => updateTag(tag.id, { hidden: !tag.hidden }), 'Échec.')}
                      >
                        {tag.hidden ? 'Afficher' : 'Masquer'}
                      </button>
                      {tag.isCustom && (
                        <>
                          <button type="button" onClick={() => merge(tag)}>
                            Fusionner
                          </button>
                          <button type="button" className="danger" onClick={() => remove(tag)}>
                            Supprimer
                          </button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
    </main>
  )
}
