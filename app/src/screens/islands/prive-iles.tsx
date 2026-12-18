import { hapticTrigger } from 'ios-haptics'
import { useEffect, useRef, useState } from 'react'
import type { ProgressResponse } from '../../../shared/api'
import { apiGet } from '../../lib/api'
import { progressText } from '../../lib/home'
import { isActive } from '../../lib/session'
import { usePageColor, useTopColor } from '../../lib/usePageColor'
import { useSortSession } from '../../lib/useSortSession'
import { SettingsPage, type SettingsTarget } from '../settings/SettingsPage'
import { type Animal, refuge, scenes } from './Island'
import { Journal } from './Journal'
import { LookGroup } from './LookGroup'
import { loadIslandLook, useIslandLook } from './look'
import { SKY_EDGES } from './Sky'

/** L'île regardée : on la retrouve en revenant d'un dossier ou du tri (le refuge au lancement). */
let lastIsland = refuge

/**
 * L'accueil des îles (ticket n°78), en essai privé pour le compte admin. Le nom du fichier compte :
 * son code sort dans « assets/prive-iles-… », que le Worker ne sert qu'à ce compte
 * (voir server/islands.ts). Ailleurs, l'accueil actuel (Home.tsx) reste tel quel.
 */
export default function IslandHome({
  onStart,
  onOpen,
  onSubject,
}: {
  onStart: () => void
  onOpen: (target: SettingsTarget) => void
  /** Toucher un animal ouvre son dossier. */
  onSubject: (id: Animal) => void
}) {
  const [settings, setSettings] = useState(false)
  const [stats, setStats] = useState(false)
  // Le refuge du baobab d'abord ; les flèches mènent à toutes les îles (essai privé).
  const [index, setIndex] = useState(() => lastIsland)
  const [progress, setProgress] = useState<ProgressResponse | null | 'offline'>(null)
  const { session } = useSortSession()
  const play = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDialogElement>(null)
  const { sky } = useIslandLook()
  // Le ciel descend jusque sous l'encoche et la barre du bas : la page reprend ses couleurs.
  usePageColor(sky === 'original' ? scenes[index].bg : SKY_EDGES[sky].bottom)
  useTopColor(sky === 'original' ? scenes[index].bg : SKY_EDGES[sky].top)

  useEffect(() => {
    loadIslandLook()
  }, [])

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
  useEffect(() => {
    const dialog = sheet.current
    if (stats && !dialog?.open) dialog?.showModal()
    if (!stats && dialog?.open) dialog.close()
  }, [stats])

  const known = progress === 'offline' ? null : progress
  const finished = known !== null && known.total > 0 && known.toSort === 0
  const started = isActive(session) || (known !== null && known.total > known.toSort)

  // Les réglages s'ouvrent à côté de l'accueil, qui se fige derrière eux : pas dedans, sinon
  // ils se figeraient aussi (aucun réglage ne répondait au toucher).
  return (
    <>
      <main inert={settings}>
        <Journal
          index={index}
          blocked={settings || stats}
          playRef={play}
          actions={{
            tokens: known ? known.tokens.toLocaleString('fr-FR') : '…',
            label: finished ? 'Voir mes dossiers' : started ? 'Continuer le tri' : 'Commencer le tri',
            // Juste après ce toucher : la vibration de l'iPhone a besoin que le bouton soit encore là.
            start: () => setTimeout(() => (finished ? onOpen('gallery') : onStart())),
            folders: () => onOpen('gallery'),
            settings: () => setSettings(true),
            stats: () => setStats(true),
            choose: (next) => {
              lastIsland = next
              setIndex(next)
            },
            subject: onSubject,
          }}
        />
        <dialog
          ref={sheet}
          className="island-sheet"
          aria-labelledby="island-sheet-title"
          onClose={() => setStats(false)}
        >
          <h2 id="island-sheet-title">
            <span className="island-coin" aria-hidden="true">
              ✦
            </span>{' '}
            {known ? `${known.tokens.toLocaleString('fr-FR')} jeton${known.tokens > 1 ? 's' : ''}` : 'Jetons'}
          </h2>
          <p>
            {progress === 'offline'
              ? 'Pas de connexion pour l’instant'
              : known
                ? progressText(known)
                : 'Chargement…'}
          </p>
          <p>Gagnés à chaque palier de photos triées. Bientôt, ils achèteront de nouvelles îles.</p>
          <small>{scenes.length} îles à découvrir</small>
          <button type="button" onClick={() => setStats(false)}>
            Fermer
          </button>
        </dialog>
      </main>
      {settings && <SettingsPage onClose={() => setSettings(false)} onOpen={onOpen} extra={<LookGroup />} />}
    </>
  )
}
