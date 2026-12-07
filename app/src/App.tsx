import { useCallback, useEffect, useRef, useState } from 'react'
import { Home } from './screens/Home'
import { SortScreen } from './screens/SortScreen'
import { TagsScreen } from './screens/TagsScreen'
import { TrashScreen } from './screens/TrashScreen'
import { WheelSettings } from './screens/WheelSettings'
import { WheelSettingsList } from './screens/WheelSettingsList'

type Screen = 'home' | 'sort' | 'tags' | 'trash' | 'wheel' | 'wheelList'

const PATHS: Record<Screen, string> = {
  home: '/',
  sort: '/tri',
  tags: '/tags',
  trash: '/corbeille',
  wheel: '/roue',
  wheelList: '/roue/liste',
}

function screenFromPath(path: string): Screen {
  // « /defile » : ancienne adresse de l'écran (ticket n°15), redirigée vers le tri.
  if (path === PATHS.tags) return 'tags'
  if (path === PATHS.trash) return 'trash'
  if (path === PATHS.wheel) return 'wheel'
  if (path === PATHS.wheelList) return 'wheelList'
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
  if (screen === 'tags') return <TagsScreen onClose={back} />
  if (screen === 'trash') return <TrashScreen onClose={back} />
  if (screen === 'wheel') return <WheelSettings onClose={back} onOpenList={() => go('wheelList')} />
  if (screen === 'wheelList') return <WheelSettingsList onClose={back} />
  return <Home onStart={() => go('sort')} onOpen={go} />
}
