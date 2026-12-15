import { Component, type ErrorInfo, type ReactNode, useState } from 'react'
import { reportError } from '../lib/errorReport'

type Props = { children: ReactNode }
type State = { error: unknown }

/**
 * Filet de sécurité (revue qualité, lot 1) : si un écran plante pendant l'affichage, React
 * efface tout et la page reste blanche. Ici, on montre à la place un écran qui rassure et
 * propose de recharger. Le tri n'est pas perdu : chaque geste est déjà rangé sur le
 * téléphone (boîte d'envoi, voir lib/outbox.ts) avant d'être envoyé.
 *
 * Une limite d'erreur doit encore être une classe en React 19 (pas d'équivalent en hook).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Écran planté', error, info.componentStack)
    reportError(error, 'render', info.componentStack)
  }

  render() {
    if (this.state.error === null) return this.props.children
    return <CrashScreen error={this.state.error} />
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name} : ${error.message}`
  return String(error)
}

/** Ce que l'écran est en train de faire après un toucher (retour du 13/12). */
type Leaving = null | 'reload' | 'home'

/**
 * Laisse au navigateur le temps de peindre « Rechargement… » avant de quitter la page :
 * sans ça, Safari part tout de suite et le bouton ne réagit pas pendant le chargement.
 */
function afterPaint(go: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(go))
}

/** L'écran montré à la place de la page blanche. Volontairement simple : il ne doit pas planter à son tour. */
export function CrashScreen({ error }: { error: unknown }) {
  const [leaving, setLeaving] = useState<Leaving>(null)

  const leave = (to: Exclude<Leaving, null>) => {
    if (leaving) return
    setLeaving(to)
    afterPaint(() => (to === 'reload' ? window.location.reload() : window.location.assign('/')))
  }

  return (
    <main className="session-dialog game-bg crash-screen" role="alert" aria-busy={leaving !== null}>
      <p className="crash-emoji" aria-hidden="true">
        🙈
      </p>
      <h1>Oups, l’écran s’est emmêlé</h1>
      <p className="session-sub">
        Ton tri est bien gardé : rien n’est perdu. Recharge pour reprendre où tu en étais.
      </p>
      <button
        type="button"
        className="tutorial-go crash-go"
        disabled={leaving !== null}
        onClick={() => leave('reload')}
      >
        {leaving === 'reload' ? (
          <>
            <span className="crash-spinner" aria-hidden="true" />
            Rechargement…
          </>
        ) : (
          'Recharger'
        )}
      </button>
      <button
        type="button"
        className="sort-link crash-home"
        disabled={leaving !== null}
        onClick={() => leave('home')}
      >
        {leaving === 'home' ? 'Retour à l’accueil…' : 'Revenir à l’accueil'}
      </button>
      <p className="crash-status" aria-live="polite">
        {leaving ? 'Un instant, l’app se recharge.' : ''}
      </p>
      <details className="crash-details">
        <summary>Détail pour Lia</summary>
        <code>{describe(error)}</code>
      </details>
    </main>
  )
}
