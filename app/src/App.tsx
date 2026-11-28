import { useEffect, useState } from 'react'
import type { HealthResponse } from '../shared/health'
import type { MeResponse } from '../shared/me'
import { ApiError, apiGet, LOGIN_URL, LOGOUT_URL } from './lib/api'

type Status =
  | { state: 'loading' }
  | { state: 'ready'; health: HealthResponse; me: MeResponse }
  | { state: 'unauthorized' }
  | { state: 'error' }

const LABELS: Record<keyof HealthResponse['checks'], string> = {
  api: 'API',
  database: 'Base de données',
  photos: 'Espace photos',
}

/** Page d'accueil provisoire : vérifie que toute la chaîne fonctionne (tickets n°10 et n°11). */
export function App() {
  const [status, setStatus] = useState<Status>({ state: 'loading' })

  useEffect(() => {
    Promise.all([apiGet<HealthResponse>('/api/health', [503]), apiGet<MeResponse>('/api/me')])
      .then(([health, me]) => setStatus({ state: 'ready', health, me }))
      .catch((err: unknown) => {
        const unauthorized = err instanceof ApiError && (err.status === 401 || err.status === 403)
        setStatus({ state: unauthorized ? 'unauthorized' : 'error' })
      })
  }, [])

  return (
    <main className="home">
      <div className="logo" aria-hidden="true">
        🦁
      </div>
      <h1>La Réserve</h1>
      <p className="subtitle">Trier ses photos de voyage comme on joue</p>

      <section className="status" aria-live="polite">
        {status.state === 'loading' && <p>Vérification…</p>}
        {status.state === 'error' && <p className="ko">L'API ne répond pas.</p>}
        {status.state === 'unauthorized' && (
          <p className="ko">
            Connexion impossible. <a href={LOGIN_URL}>Réessayer</a>
          </p>
        )}
        {status.state === 'ready' && (
          <>
            <ul>
              {Object.entries(status.health.checks).map(([key, up]) => (
                <li key={key} className={up ? 'ok' : 'ko'}>
                  <span className="dot" aria-hidden="true" />
                  {LABELS[key as keyof HealthResponse['checks']]} : {up ? 'OK' : 'en panne'}
                </li>
              ))}
            </ul>
            <p className="env">Environnement : {status.health.env}</p>
          </>
        )}
      </section>

      {status.state === 'ready' && (
        <p className="account">
          Compte : <strong>{status.me.email}</strong>
          <br />
          <a href={LOGOUT_URL}>Se déconnecter</a>
        </p>
      )}

      <p className="hint">Sur iPhone : Partager → « Sur l'écran d'accueil » pour installer l'app.</p>
    </main>
  )
}
