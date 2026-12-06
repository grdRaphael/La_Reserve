import { useEffect, useState } from 'react'
import type { BackupInfo } from '../../shared/backup'
import { apiGet } from '../lib/api'
import { autoBackup, exportCsv, exportJson } from '../lib/backupClient'
import { Emoji } from '../ui/Emoji'

/**
 * Sauvegarde (ticket n°27) : la sauvegarde automatique de la semaine se fait toute seule
 * au lancement ; les exports CSV (Excel) et JSON (complet) se font d'un tap.
 */
export function BackupPanel() {
  const [latest, setLatest] = useState<BackupInfo | null | undefined>(undefined)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const refresh = () =>
      apiGet<{ backups: BackupInfo[] }>('/api/backups')
        .then(({ backups }) => !cancelled && setLatest(backups[0] ?? null))
        .catch(() => !cancelled && setLatest(null))
    // Quelques secondes après le lancement, pour ne pas ralentir l'arrivée des photos.
    const timer = setTimeout(() => {
      void autoBackup().then(refresh)
    }, 4000)
    void refresh()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      await action()
    } catch {
      setError("L'export a échoué. Vérifie la connexion et réessaie.")
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="backup-panel">
      <p className="env">
        {latest === undefined
          ? 'Sauvegarde…'
          : latest
            ? `Dernière sauvegarde : ${new Date(latest.uploadedAt).toLocaleDateString('fr-FR')}`
            : 'Pas encore de sauvegarde'}
      </p>
      <div className="backup-actions">
        <button
          type="button"
          className="sort-link"
          disabled={busy !== null}
          onClick={() => run('csv', exportCsv)}
        >
          {busy === 'csv' ? (
            'Export…'
          ) : (
            <>
              <Emoji char="⬇️" /> Export Excel (CSV)
            </>
          )}
        </button>
        <button
          type="button"
          className="sort-link"
          disabled={busy !== null}
          onClick={() => run('json', exportJson)}
        >
          {busy === 'json' ? (
            'Export…'
          ) : (
            <>
              <Emoji char="⬇️" /> Sauvegarde complète (JSON)
            </>
          )}
        </button>
      </div>
      {error && <p className="ko">{error}</p>}
    </section>
  )
}
