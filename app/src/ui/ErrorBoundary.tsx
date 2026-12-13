import { Component, type ErrorInfo, type ReactNode } from 'react'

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

/** L'écran montré à la place de la page blanche. Volontairement simple : il ne doit pas planter à son tour. */
export function CrashScreen({ error }: { error: unknown }) {
  return (
    <main className="session-dialog game-bg crash-screen" role="alert">
      <p className="crash-emoji" aria-hidden="true">
        🙈
      </p>
      <h1>Oups, l’écran s’est emmêlé</h1>
      <p className="session-sub">
        Ton tri est bien gardé : rien n’est perdu. Recharge pour reprendre où tu en étais.
      </p>
      <button type="button" className="tutorial-go" onClick={() => window.location.reload()}>
        Recharger
      </button>
      <button type="button" className="sort-link" onClick={() => window.location.assign('/')}>
        Revenir à l’accueil
      </button>
      <details className="crash-details">
        <summary>Détail pour Lia</summary>
        <code>{describe(error)}</code>
      </details>
    </main>
  )
}
