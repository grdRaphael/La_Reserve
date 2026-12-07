import { HISTORY_MAX, type HistoryEntry } from '../../lib/history'
import { Emoji } from '../../ui/Emoji'

type Side = 'kept' | 'rejected'

/**
 * Les photos d'un des deux tas de la partie (retour du 07/12) : on revoit les écartées ou les
 * gardées, et « Annuler » remet la photo à l'écran pour la trier de nouveau (comme le bouton
 * annuler, mais pour n'importe laquelle). Le téléphone garde les 50 dernières photos.
 */
export function PileSheet({
  side,
  entries,
  onSide,
  onUndo,
  onClose,
}: {
  side: Side
  /** Les photos de la partie en cours, les plus récentes d'abord. */
  entries: HistoryEntry[]
  onSide: (side: Side) => void
  onUndo: (entry: HistoryEntry) => void
  onClose: () => void
}) {
  const rejected = entries.filter((entry) => entry.session?.rejected)
  const kept = entries.filter((entry) => entry.session && !entry.session.rejected)
  const shown = side === 'kept' ? kept : rejected
  return (
    <div className="history-sheet pile-sheet-view" role="dialog" aria-label="Photos de la partie">
      <header className="history-top">
        <h2>Cette partie</h2>
        <button type="button" className="step-next" onClick={onClose}>
          Fermer
        </button>
      </header>
      <div className="pile-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={side === 'rejected'}
          className={side === 'rejected' ? 'pile-tab rejected on' : 'pile-tab rejected'}
          onClick={() => onSide('rejected')}
        >
          ✕ Écartées <span>{rejected.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={side === 'kept'}
          className={side === 'kept' ? 'pile-tab kept on' : 'pile-tab kept'}
          onClick={() => onSide('kept')}
        >
          ✓ Gardées <span>{kept.length}</span>
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="history-empty">
          {side === 'kept' ? 'Aucune photo gardée pour l’instant.' : 'Aucune photo écartée pour l’instant.'}
        </p>
      ) : (
        <ul className="history-grid">
          {shown.map((entry) => (
            <li key={entry.photo.id} className="pile-photo">
              <img src={entry.photo.thumbUrl} alt="" loading="lazy" />
              <span className="pile-photo-summary">
                <Emoji char={entry.emoji} /> {entry.summary}
              </span>
              <button
                type="button"
                className="pile-undo"
                onClick={() => onUndo(entry)}
                aria-label={`Annuler : ${entry.summary}`}
              >
                ↩︎ Annuler
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="history-hint">
        « Annuler » remet la photo à l’écran pour la trier de nouveau. Le téléphone garde les {HISTORY_MAX}{' '}
        dernières photos.
      </p>
    </div>
  )
}
