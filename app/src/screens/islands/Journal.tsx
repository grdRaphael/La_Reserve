import { useState } from 'react'
import { type Animal, Island, scenes, useMotion } from './Island'
import './journal.css'

export type JournalActions = {
  tokens: string
  label: string
  start: () => void
  folders: () => void
  settings: () => void
  stats: () => void
  choose: (n: number) => void
  subject: (id: Animal) => void
}

/**
 * L'accueil des îles, tel que dessiné avec Codex (18/12) : le titre, les jetons et les réglages
 * en haut, l'île au milieu, puis le choix de l'île, le bouton du tri et les dossiers.
 * Les flèches parcourent toutes les îles, quelle que soit la progression (essai privé).
 */
export function Journal({
  actions,
  index,
  blocked = false,
  playRef,
}: {
  actions: JournalActions
  index: number
  blocked?: boolean
  playRef?: React.Ref<HTMLButtonElement>
}) {
  const [pause, setPause] = useState(false)
  const motion = useMotion()
  const scene = scenes[index]
  const change = (delta: number) => actions.choose((index + delta + scenes.length) % scenes.length)
  return (
    <div className="island-journal" style={{ background: scene.bg }}>
      <header>
        <h1>La Réserve</h1>
        <button type="button" aria-label={`${actions.tokens} jetons et progression`} onClick={actions.stats}>
          <span className="island-coin" aria-hidden="true">
            ✦
          </span>{' '}
          {actions.tokens}
        </button>
        <button type="button" aria-label="Réglages" onClick={actions.settings}>
          <svg
            width="23"
            height="23"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M2 7h20M2 17h20" />
            <circle fill="#fff3d4" cx="8" cy="7" r="3" />
            <circle fill="#fff3d4" cx="16" cy="17" r="3" />
          </svg>
        </button>
      </header>
      <div className="island-stage">
        <Island
          index={index}
          zoom={false}
          playing={!blocked && motion && !pause}
          fauna
          onSelect={actions.subject}
        />
      </div>
      <footer>
        <nav aria-label="Choisir une île">
          <button type="button" onClick={() => change(-1)} aria-label="Île précédente">
            ‹
          </button>
          <div aria-live="polite">
            <small>{scene.level}</small>
            <strong>{scene.name}</strong>
          </div>
          <button type="button" onClick={() => change(1)} aria-label="Île suivante">
            ›
          </button>
        </nav>
        <button ref={playRef} className="island-go" type="button" onClick={actions.start}>
          {actions.label}
        </button>
        <div className="island-tools">
          <button type="button" onClick={actions.folders}>
            Mes dossiers
          </button>
          {motion && (
            <button
              type="button"
              aria-label={pause ? 'Lire les animations' : 'Mettre en pause'}
              onClick={() => setPause(!pause)}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="currentColor">
                {pause ? <path d="M4 1 L19 10 L4 19Z" /> : <path d="M4 2h4v16H4zm8 0h4v16h-4z" />}
              </svg>
            </button>
          )}
        </div>
      </footer>
    </div>
  )
}
