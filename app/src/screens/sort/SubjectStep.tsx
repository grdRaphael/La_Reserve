import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { CATEGORIES } from '../../../shared/catalog'
import type { ChosenSubject } from '../../lib/sortFlow'
import { normalize, type SubjectOption, searchSubjects } from '../../lib/subjectSuggestions'

/** Délai avant de passer tout seul à l'étape suivante, après un sujet choisi. */
export const AUTO_ADVANCE_MS = 1200

/**
 * Étape 2 (ticket n°18) : le sujet. 4-5 suggestions seulement, plus « Autre… » pour
 * chercher dans toute la liste. Plusieurs sujets possibles (lion + zèbre) : après un tap,
 * l'étape se valide toute seule au bout d'un instant, sauf si on en touche un autre.
 */
export function SubjectStep({
  suggestions,
  allSubjects,
  chosen,
  onToggle,
  onCreate,
  onNext,
  onBack,
}: {
  suggestions: SubjectOption[]
  allSubjects: SubjectOption[]
  chosen: ChosenSubject[]
  onToggle: (subject: SubjectOption, via: ChosenSubject['via'], button: HTMLElement | null) => void
  /** Crée un sujet qui n'existe pas encore (ticket n°21) et le choisit. */
  onCreate: (label: string) => Promise<void>
  onNext: () => void
  onBack: () => void
}) {
  const [searching, setSearching] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const chosenIds = new Set(chosen.map((subject) => subject.id))

  // Validation automatique : relancée à chaque nouveau choix, annulée si plus rien n'est choisi.
  useEffect(() => {
    if (searching || chosen.length === 0) return
    setCountdown((key) => key + 1)
    const timer = setTimeout(onNext, AUTO_ADVANCE_MS)
    return () => clearTimeout(timer)
  }, [chosen, searching, onNext])

  // Un sujet choisi par la recherche prend la place de la dernière suggestion : toujours
  // 5 boutons + « Autre… », pour que la photo garde la même taille.
  const extra = allSubjects.filter(
    (subject) => chosenIds.has(subject.id) && !suggestions.some((s) => s.id === subject.id),
  )
  const kept = suggestions.slice(0, Math.max(0, suggestions.length - extra.length))
  const shown = [...kept, ...extra].slice(0, Math.max(suggestions.length, extra.length))

  return (
    <>
      <p className="sort-question">Qui est sur la photo ?</p>
      <div className="choice-grid">
        {shown.map((subject) => (
          <SubjectButton
            key={subject.id}
            subject={subject}
            selected={chosenIds.has(subject.id)}
            onPress={(button) => onToggle(subject, 'suggestion', button)}
          />
        ))}
        <button type="button" className="choice-button other" onClick={() => setSearching(true)}>
          <span className="choice-emoji" aria-hidden="true">
            🔎
          </span>
          <span className="choice-label">Autre…</span>
        </button>
      </div>
      <div className="step-nav">
        <button type="button" className="sort-link" onClick={onBack}>
          ← Catégorie
        </button>
        <button
          type="button"
          className={chosen.length > 0 ? 'step-next counting' : 'step-next'}
          onClick={onNext}
          key={countdown}
          style={{ '--countdown': `${AUTO_ADVANCE_MS}ms` } as CSSProperties}
        >
          {chosen.length > 0 ? 'Suivant →' : 'Aucun sujet →'}
        </button>
      </div>

      {searching && (
        <SubjectSearch
          subjects={allSubjects}
          chosenIds={chosenIds}
          onToggle={(subject) => onToggle(subject, 'search', null)}
          onCreate={onCreate}
          onClose={() => setSearching(false)}
        />
      )}
    </>
  )
}

function SubjectButton({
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
        {subject.emoji ?? '🏷️'}
      </span>
      <span className="choice-label">{subject.label}</span>
    </button>
  )
}

/** Recherche « Autre… » dans toute la liste, rangée par catégorie. */
function SubjectSearch({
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

  useEffect(() => {
    input.current?.focus()
  }, [])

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
                {category.emoji} {category.label}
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
