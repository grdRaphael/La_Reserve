import { useEffect, useState } from 'react'
import type { HealthResponse } from '../../shared/health'
import { apiGet } from '../lib/api'
import { Emoji } from '../ui/Emoji'
import { BackupPanel } from './BackupPanel'
import { SettingsPage, type SettingsTarget } from './settings/SettingsPage'

type Status = { state: 'loading' } | { state: 'ready'; health: HealthResponse } | { state: 'error' }

const LABELS: Record<keyof HealthResponse['checks'], string> = {
  api: 'API',
  database: 'Base de données',
  photos: 'Espace photos',
}

/** Accueil provisoire : état de l'app et accès au tri (la Réserve viendra plus tard). */
export function Home({ onStart, onOpen }: { onStart: () => void; onOpen: (target: SettingsTarget) => void }) {
  const [settings, setSettings] = useState(false)
  const [status, setStatus] = useState<Status>({ state: 'loading' })

  useEffect(() => {
    apiGet<HealthResponse>('/api/health', [503])
      .then((health) => setStatus({ state: 'ready', health }))
      .catch(() => setStatus({ state: 'error' }))
  }, [])

  return (
    <main className="home">
      <div className="logo" aria-hidden="true">
        <Emoji char="🦁" />
      </div>
      <h1>La Réserve</h1>
      <p className="subtitle">Trier ses photos de voyage comme on joue</p>

      <button type="button" className="primary" onClick={onStart}>
        Commencer le tri
      </button>
      <button type="button" className="sort-link" onClick={() => onOpen('tags')}>
        <Emoji char="🏷️" /> Mes tags
      </button>
      <button type="button" className="sort-link" onClick={() => onOpen('wheel')}>
        <Emoji char="🎡" /> Ma roue
      </button>
      <button type="button" className="sort-link" onClick={() => onOpen('trash')}>
        <Emoji char="🗑️" /> Corbeille
      </button>
      <button type="button" className="sort-link" onClick={() => setSettings(true)}>
        <Emoji char="⚙️" /> Réglages
      </button>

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

      <BackupPanel />

      {settings && <SettingsPage onClose={() => setSettings(false)} onOpen={onOpen} />}

      <p className="hint">Sur iPhone : Partager → « Sur l'écran d'accueil » pour installer l'app.</p>
    </main>
  )
}
