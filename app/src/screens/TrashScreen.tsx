import { useCallback, useEffect, useState } from 'react'
import type { PhotoCard, RejectedPhotosResponse } from '../../shared/api'
import { apiGet } from '../lib/api'
import { record } from '../lib/sortSession'
import { useHistory } from '../lib/useHistory'
import { BinIcon, ChevronLeftIcon, ResetIcon } from './settings/SettingsIcons'
import { plural } from './wheel/nodeLook'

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
    <main className="settings trash">
      <header className="settings-bar">
        <button type="button" className="settings-back" onClick={onClose} aria-label="Fermer">
          <ChevronLeftIcon size={24} />
        </button>
        <h1 className="settings-bar-title">Corbeille</h1>
        <span aria-hidden="true" />
      </header>

      <div className="settings-scroll">
        {error && <p className="settings-footer trash-error">{error}</p>}
        {total === 0 && (
          <div className="trash-empty">
            <BinIcon size={54} />
            <h2>Aucune photo écartée</h2>
            <p>Celles que tu écartes en triant arrivent ici.</p>
          </div>
        )}

        {total !== null && total > 0 && (
          <>
            <h2 className="settings-group-title">{plural(total, 'photo')}</h2>
            <ul className="trash-grid">
              {photos.map((photo) => (
                <li key={photo.id}>
                  <button type="button" onClick={() => setViewing(photo)} aria-label="Voir la photo écartée">
                    <img src={photo.thumbUrl} alt="" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
            {nextBefore !== null && (
              <div className="settings-list trash-more">
                <button
                  type="button"
                  className="settings-row is-button"
                  onClick={() => void load(nextBefore)}
                >
                  <span className="settings-label">Voir les suivantes</span>
                </button>
              </div>
            )}
            <p className="settings-footer">
              Touche une photo pour la voir en grand et la remettre dans le tri. Elles sont toutes encore sur
              ton disque dur.
            </p>
          </>
        )}
      </div>

      {viewing && (
        <div className="trash-view" role="dialog" aria-label="Photo écartée">
          <button
            type="button"
            className="settings-back"
            onClick={() => setViewing(null)}
            aria-label="Revenir à la corbeille"
          >
            <ChevronLeftIcon size={24} />
          </button>
          <img src={viewing.displayUrl} alt="" />
          <button type="button" className="trash-restore" onClick={() => restore(viewing)}>
            <ResetIcon size={22} /> Remettre dans le tri
          </button>
        </div>
      )}
    </main>
  )
}
