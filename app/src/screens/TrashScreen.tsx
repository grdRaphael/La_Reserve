import { useCallback, useEffect, useState } from 'react'
import type { PhotoCard, RejectedPhotosResponse } from '../../shared/api'
import { apiGet } from '../lib/api'
import { record } from '../lib/sortSession'
import { useHistory } from '../lib/useHistory'

/**
 * Corbeille (ticket n°24) : les photos écartées, consultables et récupérables. Rien
 * n'est jamais supprimé des originaux par l'app ; une photo restaurée revient dans le tri.
 */
export function TrashScreen({ onClose }: { onClose: () => void }) {
  const [photos, setPhotos] = useState<PhotoCard[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<PhotoCard | null>(null)
  const { remove: removeFromHistory } = useHistory()

  const load = useCallback(async (before?: number) => {
    try {
      const page = await apiGet<RejectedPhotosResponse>(
        `/api/photos/rejected?limit=60${before === undefined ? '' : `&before=${before}`}`,
      )
      setPhotos((previous) => (before === undefined ? page.photos : [...previous, ...page.photos]))
      setTotal(page.total)
      setNextBefore(page.nextBefore)
      setError(null)
    } catch {
      setError('Impossible de charger la corbeille. Vérifie la connexion.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const restore = (photo: PhotoCard) => {
    record({ type: 'photo.restore', photoId: photo.id })
    // Restaurée : elle n'a plus rien à faire dans l'historique « Écartée ».
    removeFromHistory(photo.id)
    setPhotos((previous) => previous.filter((item) => item.id !== photo.id))
    setTotal((value) => (value === null ? value : Math.max(0, value - 1)))
    setViewing(null)
  }

  return (
    <main className="tags-screen">
      <header className="tags-top">
        <button type="button" className="sort-back" onClick={onClose} aria-label="Retour à l'accueil">
          ←
        </button>
        <h1>Corbeille{total !== null ? ` (${total})` : ''}</h1>
      </header>
      <p className="history-hint">
        Les photos écartées restent ici, et sur ton disque dur. Touche une photo pour la voir et la remettre
        dans le tri.
      </p>

      {error && <p className="tags-error">{error}</p>}
      {total === 0 && <p className="tags-empty">La corbeille est vide.</p>}

      <ul className="history-grid">
        {photos.map((photo) => (
          <li key={photo.id}>
            <button type="button" onClick={() => setViewing(photo)} aria-label="Voir la photo écartée">
              <img src={photo.thumbUrl} alt="" loading="lazy" />
            </button>
          </li>
        ))}
      </ul>

      {nextBefore !== null && (
        <button type="button" className="create-tag" onClick={() => void load(nextBefore)}>
          Voir les suivantes
        </button>
      )}

      {viewing && (
        <div className="trash-view" role="dialog" aria-label="Photo écartée">
          <img src={viewing.displayUrl} alt="" />
          <div className="create-actions">
            <button type="button" className="sort-link" onClick={() => setViewing(null)}>
              Fermer
            </button>
            <button type="button" className="step-next" onClick={() => restore(viewing)}>
              ↩︎ Remettre dans le tri
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
