import { type ComponentProps, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { SUBJECTS } from '../shared/catalog'
import type { MeResponse } from '../shared/me'
import { ApiError, apiGet } from './lib/api'
import { autoBackup } from './lib/backupClient'
import { startExperiments, stopExperiments, useExperiment } from './lib/experiments'
import { setPendingReopen } from './lib/library'
import { isOverlayPop } from './lib/overlayHistory'
import { SIGNED_OUT_EVENT } from './lib/signIn'
import { GalleryScreen } from './screens/gallery/GalleryScreen'
import { Home } from './screens/Home'
import { ImportScreen } from './screens/ImportScreen'
import { LightroomScreen } from './screens/LightroomScreen'
import { LoginScreen } from './screens/LoginScreen'
import { SortScreen } from './screens/SortScreen'
import { LibraryScreen } from './screens/wheel/Library'

/**
 * L'accueil des îles (ticket n°78), chargé seulement pour le compte admin : son code n'est servi
 * qu'à lui (voir server/islands.ts). S'il ne se charge pas, l'accueil actuel prend le relais.
 */
const IslandHome = lazy(() =>
  import('./screens/islands/prive-iles').catch(() => ({
    default: ({ onStart, onOpen }: ComponentProps<typeof Home> & { onSubject: (id: string) => void }) => (
      <Home onStart={onStart} onOpen={onOpen} />
    ),
  })),
)

/** Le tri en deux temps (expérimentation du 18/12), chargé seulement quand il est allumé. */
const SimpleSortScreen = lazy(() => import('./screens/simple/SimpleSortScreen'))

type Screen = 'home' | 'sort' | 'gallery' | 'trash' | 'wheel' | 'import' | 'lightroom'

const PATHS: Record<Screen, string> = {
  home: '/',
  sort: '/tri',
  gallery: '/galerie',
  trash: '/corbeille',
  wheel: '/roue',
  import: '/import',
  lightroom: '/lightroom',
}

function screenFromPath(path: string): Screen {
  // « /defile » : ancienne adresse de l'écran (ticket n°15), redirigée vers le tri.
  if (path === PATHS.gallery) return 'gallery'
  if (path === PATHS.trash) return 'trash'
  if (path === PATHS.import) return 'import'
  if (path === PATHS.lightroom) return 'lightroom'
  // Anciennes pages regroupées dans « Dossiers et tags » : la liste de « Ma roue », et « Tous les tags ».
  if (path === PATHS.wheel || path === '/roue/liste' || path === '/tags') return 'wheel'
  return path === PATHS.sort || path === '/defile' ? 'sort' : 'home'
}

/** Navigation simple entre les écrans, avec le bouton retour du navigateur. */
export function App() {
  const [screen, setScreen] = useState<Screen>(() => screenFromPath(window.location.pathname))

  useEffect(() => {
    const onPop = () => {
      // Le retour n'a fermé que le comparateur (ou sa loupe) : on reste sur le même écran.
      if (isOverlayPop()) return
      setScreen(screenFromPath(window.location.pathname))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Combien d'écrans de l'app sont empilés derrière celui-ci : « fermer » revient à
  // l'écran d'où l'on vient (le tri, si la roue a été ouverte depuis les réglages du tri).
  const depth = useRef(0)

  useEffect(() => {
    const onPop = () => {
      if (isOverlayPop()) return
      depth.current = Math.max(0, depth.current - 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Connexion privée (ticket n°11) : sans session, l'écran de connexion remplace l'app.
  // Sans réseau, on laisse l'app s'ouvrir : chaque écran sait dire qu'il est hors ligne.
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [demo, setDemo] = useState(false)
  const [islands, setIslands] = useState(false)
  useEffect(() => {
    const out = () => {
      stopExperiments()
      setSignedIn(false)
    }
    window.addEventListener(SIGNED_OUT_EVENT, out)
    apiGet<MeResponse>('/api/me')
      .then((me) => {
        setDemo(me.demo)
        setIslands(me.islands)
        startExperiments(me)
        setSignedIn(true)
      })
      .catch((err: unknown) => setSignedIn(!(err instanceof ApiError && err.status === 401)))
    return () => window.removeEventListener(SIGNED_OUT_EVENT, out)
  }, [])

  // La sauvegarde automatique de la semaine (ticket n°27), quelques secondes après le lancement
  // pour ne pas ralentir l'arrivée des photos. Jamais dans la démonstration, en lecture seule.
  useEffect(() => {
    if (!signedIn || demo) return
    const timer = setTimeout(() => void autoBackup(), 4000)
    return () => clearTimeout(timer)
  }, [signedIn, demo])

  /** Le tri en deux temps (expérimentation du 18/12), à la place du tri actuel. */
  const simpleSort = useExperiment('simpleSort')

  const go = useCallback((target: Screen, subject?: string) => {
    window.history.pushState(subject ? { subject } : null, '', PATHS[target] + window.location.search)
    depth.current += 1
    setScreen(target)
  }, [])

  const back = useCallback(() => {
    if (depth.current > 0) window.history.back()
    else go('home')
  }, [go])

  if (signedIn === null) return null
  // Un lien de réinitialisation s'ouvre même si l'appareil est encore connecté.
  if (!signedIn || new URLSearchParams(window.location.search).has('reinitialisation')) return <LoginScreen />
  if (screen === 'sort')
    return simpleSort ? (
      <Suspense fallback={null}>
        <SimpleSortScreen onClose={() => go('home')} onOpen={go} />
      </Suspense>
    ) : (
      <SortScreen onClose={() => go('home')} onOpen={go} />
    )
  // La corbeille est devenue l'onglet « Écartées » de la galerie.
  if (screen === 'gallery' || screen === 'trash')
    return (
      <GalleryScreen
        initialTab={screen === 'trash' ? 'rejected' : 'folders'}
        initialSubject={SUBJECTS.find(({ id }) => id === window.history.state?.subject)}
        onClose={back}
        onReopen={(photo) => {
          setPendingReopen(photo)
          go('sort')
        }}
      />
    )
  if (screen === 'wheel') return <LibraryScreen onClose={back} />
  if (screen === 'import') return <ImportScreen onClose={back} onStart={() => go('sort')} />
  if (screen === 'lightroom') return <LightroomScreen onClose={back} />
  if (islands)
    return (
      <Suspense fallback={null}>
        <IslandHome onStart={() => go('sort')} onOpen={go} onSubject={(id) => go('gallery', id)} />
      </Suspense>
    )
  return <Home onStart={() => go('sort')} onOpen={go} />
}
