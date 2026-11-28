import { useEffect, useState } from 'react'
import type { HealthResponse } from '../shared/health'

type Status = { state: 'loading' } | { state: 'ready'; health: HealthResponse } | { state: 'error' }

const LABELS: Record<keyof HealthResponse['checks'], string> = {
  api: 'API',
  database: 'Base de données',
  photos: 'Espace photos',
}

/** Page d'accueil provisoire : vérifie que toute la chaîne fonctionne (ticket n°10). */
export function App() {
  const [status, setStatus] = useState<Status>({ state: 'loading' })

  useEffect(() => {
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => res.json() as Promise<HealthResponse>)
      .then((health) => setStatus({ state: 'ready', health }))
      .catch(() => setStatus({ state: 'error' }))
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

      <p className="hint">Sur iPhone : Partager → « Sur l'écran d'accueil » pour installer l'app.</p>
    </main>
  )
}
