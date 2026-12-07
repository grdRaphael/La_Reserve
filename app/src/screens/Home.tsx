import { hapticTrigger } from 'ios-haptics'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { ProgressResponse } from '../../shared/api'
import { ambientCss, ambientEdgeCss, DEFAULT_AMBIENT } from '../lib/ambient'
import { apiGet } from '../lib/api'
import { isLightColor } from '../lib/cardColor'
import { homeCards, progressText } from '../lib/home'
import { isActive } from '../lib/session'
import { usePageColor } from '../lib/usePageColor'
import { useSortSession } from '../lib/useSortSession'
import { GearIcon, TagIcon } from './settings/SettingsIcons'
import { SettingsPage, type SettingsTarget } from './settings/SettingsPage'
import { CardFace } from './sort/CardFace'
import { TrashIcon } from './sort/Icons'

/** Où se pose chaque carte : la première au milieu, devant les deux autres. */
const SIDES = ['middle', 'left', 'right'] as const

/**
 * L'accueil (revue du 07/12 : « on joue en couleur, on range en noir »), habillé comme le tri :
 * ses cartes les plus collectionnées, où elle en est, et un gros bouton pour jouer.
 */
export function Home({ onStart, onOpen }: { onStart: () => void; onOpen: (target: SettingsTarget) => void }) {
  const [settings, setSettings] = useState(false)
  const [progress, setProgress] = useState<ProgressResponse | null | 'offline'>(null)
  const { session } = useSortSession()
  const play = useRef<HTMLButtonElement>(null)
  usePageColor(ambientEdgeCss(DEFAULT_AMBIENT))

  useEffect(() => {
    let live = true
    apiGet<ProgressResponse>('/api/progress')
      .then((value) => live && setProgress(value))
      .catch(() => live && setProgress('offline'))
    return () => {
      live = false
    }
  }, [])
  // La vibration de l'iPhone, sur un vrai toucher.
  useEffect(() => {
    hapticTrigger(play.current ?? undefined)
  }, [])

  const known = progress === 'offline' ? null : progress
  const done = known ? known.total - known.toSort : 0

  return (
    <main className="home" style={{ '--ambient': ambientCss(DEFAULT_AMBIENT) } as CSSProperties}>
      <div className="sort-edge" aria-hidden="true" />
      <header className="home-top">
        <button
          type="button"
          className="glass-round"
          onClick={() => onOpen('wheel')}
          aria-label="Dossiers et tags"
        >
          <TagIcon size={22} />
        </button>
        <button type="button" className="glass-round" onClick={() => onOpen('trash')} aria-label="Corbeille">
          <TrashIcon />
        </button>
        <button type="button" className="glass-round" onClick={() => setSettings(true)} aria-label="Réglages">
          <GearIcon size={22} />
        </button>
      </header>

      <div className="home-cards" aria-hidden="true">
        {progress !== null &&
          homeCards(known).map((subject, index) => (
            <div
              key={subject.id}
              className={[
                'hand-card',
                `home-card-${SIDES[index]}`,
                SIDES[index],
                isLightColor(subject.color) && 'light',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ '--card-color': subject.color } as CSSProperties}
            >
              <CardFace
                label={subject.label}
                emoji={subject.emoji}
                count={known && (known.subjects.find(({ tagId }) => tagId === subject.id)?.count ?? 0)}
              />
            </div>
          ))}
      </div>

      <div className="home-title">
        <h1>La Réserve</h1>
        <p>Trier ses photos de voyage comme on joue</p>
      </div>

      <div className="home-progress" aria-live="polite">
        <div className="home-bar" aria-hidden="true">
          {done > 0 && known && <span style={{ width: `${(done / known.total) * 100}%` }} />}
        </div>
        <p>
          {progress === 'offline' ? 'Pas de connexion pour l’instant' : known ? progressText(known) : ' '}
        </p>
      </div>

      <button
        ref={play}
        type="button"
        className="play-button"
        // Juste après ce toucher : la vibration de l'iPhone a besoin que le bouton soit encore là.
        onClick={() => setTimeout(onStart)}
      >
        <span className="play-face">{isActive(session) ? 'Continuer' : 'Jouer'}</span>
      </button>
      <p className="home-hint">Pour l'installer sur iPhone : Partager, puis « Sur l'écran d'accueil ».</p>

      {settings && <SettingsPage onClose={() => setSettings(false)} onOpen={onOpen} />}
    </main>
  )
}
