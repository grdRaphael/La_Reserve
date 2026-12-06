import type { HistoryEntry } from '../../lib/history'
import { Emoji } from '../../ui/Emoji'

/**
 * Historique des 50 dernières photos (ticket n°22) : un tap rouvre la photo pour la
 * trier de nouveau (ses anciennes réponses sont effacées, le journal les garde).
 */
export function HistorySheet({
  history,
  onReopen,
  onClose,
}: {
  history: HistoryEntry[]
  onReopen: (entry: HistoryEntry) => void
  onClose: () => void
}) {
  return (
    <div className="history-sheet" role="dialog" aria-label="Dernières photos">
      <header className="history-top">
        <h2>Dernières photos</h2>
        <button type="button" className="step-next" onClick={onClose}>
          Fermer
        </button>
      </header>
      {history.length === 0 ? (
        <p className="history-empty">Aucune photo triée pour l'instant.</p>
      ) : (
        <ul className="history-grid">
          {history.map((entry) => (
            <li key={entry.photo.id}>
              <button type="button" onClick={() => onReopen(entry)} aria-label={`Rouvrir : ${entry.summary}`}>
                <img src={entry.photo.thumbUrl} alt="" loading="lazy" />
                <span>
                  <Emoji char={entry.emoji} /> {entry.summary}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="history-hint">Touche une photo pour la trier de nouveau.</p>
    </div>
  )
}
