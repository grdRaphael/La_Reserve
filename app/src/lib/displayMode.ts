/**
 * Comment l'app est ouverte (retour du 07/12) : installée sur l'écran d'accueil (« app ») ou
 * dans Safari / Chrome (« browser »). Installée, il n'y a pas de barre d'adresse en bas : la
 * main de cartes peut descendre jusqu'au bord. Le CSS lit `html[data-display]`.
 *
 * - `display-mode: standalone` : la norme, reconnue par Safari et Chrome ;
 * - `navigator.standalone` : l'ancienne façon propre à l'iPhone, gardée en secours.
 */
export type DisplayMode = 'app' | 'browser'

type StandaloneNavigator = Navigator & { standalone?: boolean }

export function displayMode(
  matches: (query: string) => boolean = (query) => window.matchMedia(query).matches,
  standalone: boolean | undefined = (navigator as StandaloneNavigator).standalone,
): DisplayMode {
  return matches('(display-mode: standalone)') || matches('(display-mode: fullscreen)') || standalone === true
    ? 'app'
    : 'browser'
}

/** Pose le mode sur la page et le tient à jour (installation pendant l'utilisation). */
export function watchDisplayMode() {
  const apply = () => {
    document.documentElement.dataset.display = displayMode()
  }
  apply()
  window.matchMedia('(display-mode: standalone)').addEventListener('change', apply)
}
