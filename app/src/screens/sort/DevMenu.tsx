import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Milestone } from '../../../shared/api'
import {
  PHOTOS_PER_GLOBAL_MILESTONE,
  PHOTOS_PER_MILESTONE,
  TOKENS_PER_GLOBAL_MILESTONE,
  TOKENS_PER_MILESTONE,
} from '../../../shared/constants'
import { type SortSession, startSession } from '../../lib/session'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { VERSION } from '../../lib/version'
import { Emoji } from '../../ui/Emoji'
import { ChevronDownIcon } from './Icons'

/** Ce qu'on rejoue ou ce qu'on essaie : rien n'est enregistré, sauf le tri d'une rafale. */
export type Demo =
  | { kind: 'milestone'; milestone: Milestone }
  | { kind: 'start' | 'end' | 'tutorial' | 'burst' }

/** Une partie inventée, pour revoir son bilan. */
export const DEMO_TOKENS = TOKENS_PER_MILESTONE
export function demoSession(): SortSession {
  return {
    ...startSession(20, 0),
    done: 20,
    rejected: 6,
    waouh: 3,
    subjects: { lion: 6, girafe: 4, zebre: 3 },
  }
}

type Choice = { emoji: string; label: string; demo: Demo }

/** Les animations de la partie (celles d'une photo se voient assez en triant). */
function gameChoices(animal: SubjectOption | undefined): Choice[] {
  const choices: Choice[] = [
    { emoji: '🦁', label: 'Début de partie', demo: { kind: 'start' } },
    { emoji: '🎉', label: 'Fin de partie', demo: { kind: 'end' } },
    {
      emoji: '🏆',
      label: `${PHOTOS_PER_GLOBAL_MILESTONE} photos triées`,
      demo: {
        kind: 'milestone',
        milestone: {
          kind: 'global',
          level: 1,
          photos: PHOTOS_PER_GLOBAL_MILESTONE,
          tokens: TOKENS_PER_GLOBAL_MILESTONE,
        },
      },
    },
  ]
  if (animal)
    choices.push({
      emoji: animal.emoji ?? '🏷️',
      label: `${PHOTOS_PER_MILESTONE} photos de ${animal.label}`,
      demo: {
        kind: 'milestone',
        milestone: { kind: 'subject', tagId: animal.id, level: 1, tokens: TOKENS_PER_MILESTONE },
      },
    })
  choices.push({ emoji: '👆', label: 'Tutoriel', demo: { kind: 'tutorial' } })
  return choices
}

/** Les fonctions à essayer sans attendre qu'elles se présentent. */
const FEATURES: Choice[] = [{ emoji: '📸', label: 'Photos similaires', demo: { kind: 'burst' } }]

/**
 * Mode test (demandes du 07/12 et du 11/12) : un bouton à côté du numéro de version, qui
 * rejoue les animations de la partie et amène les fonctions à essayer (une rafale à comparer).
 */
export function DevMenu({ subjects, onPlay }: { subjects: SubjectOption[]; onPlay: (demo: Demo) => void }) {
  const [open, setOpen] = useState(false)
  const play = (demo: Demo) => {
    setOpen(false)
    onPlay(demo)
  }
  const animal = subjects.find((subject) => subject.id === 'lion') ?? subjects[0]
  const choices = (list: Choice[]) => (
    <div className="dev-choices">
      {list.map(({ emoji, label, demo }) => (
        <button key={label} type="button" className="dev-choice" onClick={() => play(demo)}>
          <Emoji char={emoji} /> {label}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <button
        type="button"
        className="dev-button glass"
        onClick={() => setOpen(true)}
        aria-label={`Version ${VERSION}, mode test`}
        aria-expanded={open}
      >
        <strong>{VERSION}</strong>
        <span>Test</span>
        <ChevronDownIcon />
      </button>
      {open &&
        createPortal(
          <div className="dev-layer">
            <button type="button" className="plus-out" aria-label="Fermer" onClick={() => setOpen(false)} />
            <section className="dev-menu" role="dialog" aria-label="Mode test">
              <h2>Animations</h2>
              {choices(gameChoices(animal))}
              <h2>À tester</h2>
              {choices(FEATURES)}
            </section>
          </div>,
          document.body,
        )}
    </>
  )
}
