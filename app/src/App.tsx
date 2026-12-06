import { useCallback, useEffect, useState } from 'react'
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

  const go = useCallback((target: Screen) => {
    window.history.pushState(null, '', PATHS[target] + window.location.search)
    setScreen(target)
  }, [])

  if (screen === 'sort') return <SortScreen onClose={() => go('home')} onOpenWheel={() => go('wheel')} />
  if (screen === 'tags') return <TagsScreen onClose={() => go('home')} />
  if (screen === 'trash') return <TrashScreen onClose={() => go('home')} />
  if (screen === 'wheel')
    return <WheelSettings onClose={() => go('home')} onOpenList={() => go('wheelList')} />
  if (screen === 'wheelList') return <WheelSettingsList onClose={() => go('wheel')} />
  return (
    <Home
      onStart={() => go('sort')}
      onOpenTags={() => go('tags')}
      onOpenTrash={() => go('trash')}
      onOpenWheel={() => go('wheel')}
    />
  )
}
