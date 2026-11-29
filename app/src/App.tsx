import { useCallback, useEffect, useState } from 'react'
import { Home } from './screens/Home'
import { PhotoStream } from './screens/PhotoStream'

type Screen = 'home' | 'stream'

const PATHS: Record<Screen, string> = { home: '/', stream: '/defile' }

function screenFromPath(path: string): Screen {
  return path === PATHS.stream ? 'stream' : 'home'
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

  if (screen === 'stream') return <PhotoStream onClose={() => go('home')} />
  return <Home onOpenStream={() => go('stream')} />
}
