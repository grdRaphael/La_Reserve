import { useCallback, useEffect, useRef, useState } from 'react'
import type { MeResponse } from '../shared/me'
import { apiGet } from './lib/api'
import { autoBackup } from './lib/backupClient'
import { Home } from './screens/Home'
import { SortScreen } from './screens/SortScreen'
import { TrashScreen } from './screens/TrashScreen'
import { LibraryScreen } from './screens/wheel/Library'

type Screen = 'home' | 'sort' | 'trash' | 'wheel'

const PATHS: Record<Screen, string> = {
  home: '/',
  sort: '/tri',
  trash: '/corbeille',
  wheel: '/roue',
}

function screenFromPath(path: string): Screen {
  // « /defile » : ancienne adresse de l'écran (ticket n°15), redirigée vers le tri.
  if (path === PATHS.trash) return 'trash'
  // Anciennes pages regroupées dans « Dossiers et tags » : la liste de « Ma roue », et « Tous les tags ».
  if (path === PATHS.wheel || path === '/roue/liste' || path === '/tags') return 'wheel'
  return path === PATHS.sort || path === '/defile' ? 'sort' : 'home'
}

/** Navigation simple entre les écrans, avec le bouton retour du navigateur. */
export function App() {
  const [screen, setScreen] = useState<Screen>(() => screenFromPath(window.location.pathname))

  useEffect(() => {
    const onPop = () => setScreen(screenFromPath(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Combien d'écrans de l'app sont empilés derrière celui-ci : « fermer » revient à
  // l'écran d'où l'on vient (le tri, si la roue a été ouverte depuis les réglages du tri).
  const depth = useRef(0)

  useEffect(() => {
    const onPop = () => {
      depth.current = Math.max(0, depth.current - 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Session expirée (ticket n°11) : l'app installée s'ouvre depuis son cache, sans passer par
  // Access ; ce premier appel renvoie alors vers l'écran du code reçu par e-mail.
  useEffect(() => {
    void apiGet<MeResponse>('/api/me').catch(() => undefined)
  }, [])

  // La sauvegarde automatique de la semaine (ticket n°27), quelques secondes après le lancement
  // pour ne pas ralentir l'arrivée des photos.
  useEffect(() => {
    const timer = setTimeout(() => void autoBackup(), 4000)
    return () => clearTimeout(timer)
  }, [])

  const go = useCallback((target: Screen) => {
    window.history.pushState(null, '', PATHS[target] + window.location.search)
    depth.current += 1
    setScreen(target)
  }, [])

  const back = useCallback(() => {
    if (depth.current > 0) window.history.back()
    else go('home')
  }, [go])

  if (screen === 'sort') return <SortScreen onClose={() => go('home')} onOpen={go} />
  if (screen === 'trash') return <TrashScreen onClose={back} />
  if (screen === 'wheel') return <LibraryScreen onClose={back} />
  return <Home onStart={() => go('sort')} onOpen={go} />
}
