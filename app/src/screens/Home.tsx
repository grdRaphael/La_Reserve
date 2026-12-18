import { hapticTrigger } from 'ios-haptics'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { ProgressResponse } from '../../shared/api'
import { ambientCss, ambientEdgeCss, DEFAULT_AMBIENT } from '../lib/ambient'
import { apiGet } from '../lib/api'
import { REFUGE_LILAC, useExperiment } from '../lib/experiments'
import { homeCards, progressText } from '../lib/home'
import { isActive } from '../lib/session'
import { usePageColor, useTopColor } from '../lib/usePageColor'
import { useSortSession } from '../lib/useSortSession'
import { Emoji } from '../ui/Emoji'
import { GearIcon, TagIcon } from './settings/SettingsIcons'
import { SettingsPage, type SettingsTarget } from './settings/SettingsPage'
import { CardFan } from './sort/CardFan'
import { GalleryIcon } from './sort/Icons'

/**
 * L'accueil (revue du 07/12 : « on joue en couleur, on range en noir »), habillé comme le tri :
 * ses cartes les plus collectionnées, où elle en est, et un gros bouton pour jouer.
 */
export function Home({ onStart, onOpen }: { onStart: () => void; onOpen: (target: SettingsTarget) => void }) {
  const [settings, setSettings] = useState(false)
  const [progress, setProgress] = useState<ProgressResponse | null | 'offline'>(null)
  const { session } = useSortSession()
  const play = useRef<HTMLButtonElement>(null)
  // Avec la palette du Refuge (expérimentation du 18/12), le haut et le bas restent lilas.
  const refuge = useExperiment('refuge')
  usePageColor(refuge ? REFUGE_LILAC : ambientEdgeCss(DEFAULT_AMBIENT))
  useTopColor(refuge ? REFUGE_LILAC : ambientCss(DEFAULT_AMBIENT))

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
  const [aboutTokens, setAboutTokens] = useState(false)
  const done = known ? known.total - known.toSort : 0

  return (
    <main className="home game-bg" style={{ '--ambient': ambientCss(DEFAULT_AMBIENT) } as CSSProperties}>
      <header className="home-top">
        <button
          type="button"
          className="glass-round"
          onClick={() => onOpen('wheel')}
          aria-label="Dossiers et tags"
        >
          <TagIcon size={22} />
        </button>
        <button
          type="button"
          className="glass-round"
          onClick={() => onOpen('gallery')}
          aria-label="Photos triées"
        >
          <GalleryIcon />
        </button>
        <button type="button" className="glass-round" onClick={() => setSettings(true)} aria-label="Réglages">
          <GearIcon size={22} />
        </button>
      </header>

      <CardFan
        cards={
          progress === null
            ? []
            : homeCards(known).map((subject) => ({
                ...subject,
                count: known && (known.subjects.find(({ tagId }) => tagId === subject.id)?.count ?? 0),
              }))
        }
      />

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
        {/* Les jetons des paliers (retour du 07/12 : ils n'ont plus de place pendant le tri). */}
        {known && known.tokens > 0 && (
          <button
            type="button"
            className="home-tokens"
            aria-expanded={aboutTokens}
            onClick={() => setAboutTokens((open) => !open)}
          >
            <Emoji char="🪙" /> {known.tokens.toLocaleString('fr-FR')} jeton{known.tokens > 1 ? 's' : ''}
          </button>
        )}
        {aboutTokens && (
          <p className="home-tokens-about">
            Gagnés à chaque palier de photos triées. Bientôt, ils serviront à décorer la Réserve.
          </p>
        )}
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
