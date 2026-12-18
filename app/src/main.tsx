import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { watchDisplayMode } from './lib/displayMode'
import { watchErrors } from './lib/errorReport'
import { watchSignedOut } from './lib/signIn'
import { ErrorBoundary } from './ui/ErrorBoundary'
import './styles.css'
// La palette du Refuge (expérimentation du 18/12) : sans effet tant que le thème n'est pas posé.
import './refuge.css'

// En premier : une erreur au démarrage doit être suivie aussi.
watchErrors()
watchDisplayMode()
watchSignedOut()

/**
 * Après une mise en ligne, une page restée ouverte peut demander un morceau d'écran (tri
 * simplifié, îles…) qui n'existe plus : le serveur répond alors par la page d'accueil et l'écran
 * plante (vu le 18/12 dans le simulateur). On recharge une fois pour prendre la nouvelle version ;
 * pas plus d'une fois toutes les 30 s, pour ne jamais boucler.
 */
const STALE_RELOAD_KEY = 'reserve:stale-chunk-reload'
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem(STALE_RELOAD_KEY) ?? 0)
  if (Date.now() - last < 30_000) return
  sessionStorage.setItem(STALE_RELOAD_KEY, String(Date.now()))
  window.location.reload()
})

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
