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
import { Emoji } from '../../ui/Emoji'
import { PlayIcon } from './Icons'

/** Ce qu'on rejoue : rien n'est enregistré, ni photo triée ni pièce gagnée. */
export type Demo =
  | { kind: 'milestone'; milestone: Milestone }
  | { kind: 'start' | 'end' | 'waouh' | 'expo' | 'sticker' | 'combo' | 'shiny' | 'later' | 'tutorial' }

/** Les animations courtes s'effacent toutes seules ; les autres se ferment à la main. */
export const DEMO_MS: Partial<Record<Demo['kind'], number>> = { sticker: 4000, shiny: 8000 }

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

const GAME: { emoji: string; label: string; demo: Demo }[] = [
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
  { emoji: '👆', label: 'Tutoriel', demo: { kind: 'tutorial' } },
]

const PHOTO: { emoji: string; label: string; demo: Demo }[] = [
  { emoji: '😍', label: 'Waouh', demo: { kind: 'waouh' } },
  { emoji: '🖼️', label: 'Expo', demo: { kind: 'expo' } },
  { emoji: '🦒', label: 'Tag posé', demo: { kind: 'sticker' } },
  { emoji: '🔥', label: 'Combo', demo: { kind: 'combo' } },
  { emoji: '✨', label: 'Carte brillante', demo: { kind: 'shiny' } },
  { emoji: '⏳', label: 'Plus tard', demo: { kind: 'later' } },
]

/**
 * Pendant le développement (demande du 07/12) : un bouton à côté du numéro de version, qui
 * rejoue les animations sans avoir à trier de quoi les déclencher.
 */
export function DevMenu({ subjects, onPlay }: { subjects: SubjectOption[]; onPlay: (demo: Demo) => void }) {
  const [open, setOpen] = useState(false)
  const play = (demo: Demo) => {
    setOpen(false)
    onPlay(demo)
  }
  const choices = (list: typeof GAME) => (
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
        className="dev-button"
        onClick={() => setOpen(true)}
        aria-label="Essayer les animations"
      >
        <PlayIcon />
      </button>
      {open &&
        createPortal(
          <div className="dev-layer">
            <button type="button" className="plus-out" aria-label="Fermer" onClick={() => setOpen(false)} />
            <section className="dev-menu" role="dialog" aria-label="Essayer les animations">
              <h2>Pendant la partie</h2>
              {choices(GAME)}
              <h2>Sur une photo</h2>
              {choices(PHOTO)}
              <h2>{PHOTOS_PER_MILESTONE} photos de…</h2>
              <div className="dev-subjects">
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    type="button"
                    aria-label={`${PHOTOS_PER_MILESTONE} photos de ${subject.label}`}
                    onClick={() =>
                      play({
                        kind: 'milestone',
                        milestone: {
                          kind: 'subject',
                          tagId: subject.id,
                          level: 1,
                          tokens: TOKENS_PER_MILESTONE,
                        },
                      })
                    }
                  >
                    <Emoji char={subject.emoji ?? '🏷️'} />
                  </button>
                ))}
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  )
}
