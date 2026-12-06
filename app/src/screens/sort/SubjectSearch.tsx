import { type CSSProperties, useRef, useState } from 'react'
import { CATEGORIES } from '../../../shared/catalog'
import { normalize, type SubjectOption, searchSubjects } from '../../lib/subjectSuggestions'
import { Emoji } from '../../ui/Emoji'

export function SubjectButton({
  subject,
  selected,
  onPress,
}: {
  subject: SubjectOption
  selected: boolean
  onPress: (button: HTMLElement) => void
}) {
  return (
    <button
      type="button"
      className={selected ? 'choice-button selected' : 'choice-button'}
      style={{ '--choice-color': subject.color ?? '#8D99AE' } as CSSProperties}
      onClick={(event) => onPress(event.currentTarget)}
      aria-pressed={selected}
    >
      <span className="choice-emoji" aria-hidden="true">
        <Emoji char={subject.emoji ?? '🏷️'} />
      </span>
      <span className="choice-label">{subject.label}</span>
    </button>
  )
}

/** Recherche « Autre… » dans toute la liste, rangée par catégorie. */
export function SubjectSearch({
  subjects,
  chosenIds,
  onToggle,
  onCreate,
  onClose,
}: {
  subjects: SubjectOption[]
  chosenIds: Set<string>
  onToggle: (subject: SubjectOption) => void
  onCreate: (label: string) => Promise<void>
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const label = query.trim()
  const exists = subjects.some((subject) => normalize(subject.label) === normalize(label))
  const input = useRef<HTMLInputElement>(null)
  const results = searchSubjects(subjects, query)

  // Pas de clavier d'office (retour du 04/12) : on voit d'abord les catégories ; le clavier
  // ne s'ouvre que si on touche le champ de recherche.

  return (
    <div className="subject-search" role="dialog" aria-label="Chercher un sujet">
      <div className="subject-search-bar">
        <input
          ref={input}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Lion, girafe, coucher de soleil…"
          aria-label="Nom du sujet"
          enterKeyHint="done"
        />
        <button type="button" className="step-next" onClick={onClose}>
          OK
        </button>
      </div>
      <div className="subject-search-list">
        {CATEGORIES.map((category) => {
          const inCategory = results.filter((subject) => subject.category === category.id)
          if (inCategory.length === 0) return null
          return (
            <section key={category.id}>
              <h2>
                <Emoji char={category.emoji} /> {category.label}
              </h2>
              <div className="subject-search-items">
                {inCategory.map((subject) => (
                  <SubjectButton
                    key={subject.id}
                    subject={subject}
                    selected={chosenIds.has(subject.id)}
                    onPress={() => onToggle(subject)}
                  />
                ))}
              </div>
            </section>
          )
        })}
        {results.length === 0 && <p className="subject-search-empty">Aucun sujet « {label} ».</p>}
        {label && !exists && (
          <button
            type="button"
            className="create-tag"
            disabled={creating}
            onClick={async () => {
              setCreating(true)
              try {
                await onCreate(label)
                setQuery('')
              } finally {
                setCreating(false)
              }
            }}
          >
            ＋ Créer le sujet « {label} »
          </button>
        )}
      </div>
    </div>
  )
}
