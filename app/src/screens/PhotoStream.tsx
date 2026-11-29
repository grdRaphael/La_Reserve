import { useCallback, useEffect, useRef, useState } from 'react'
import type { PhotoCard } from '../../shared/api'
import { DisplayMetrics, type DisplayStats } from '../lib/displayMetrics'
import { usePhotoQueue } from '../lib/usePhotoQueue'

const showMetrics = new URLSearchParams(window.location.search).has('mesures')

/**
 * Défilé des photos à trier (ticket n°15) : vérifie que la photo suivante s'affiche
 * instantanément. Le vrai écran de tri, avec les étapes, viendra avec les tickets n°16 à n°19.
 *
 * Pile de cartes (leçon du spike) : la photo suivante est déjà affichée sous la photo
 * courante. Au passage, l'élément de la suivante devient la photo du dessus, sans recharger.
 */
export function PhotoStream({ onClose }: { onClose: () => void }) {
  const { queue, state } = usePhotoQueue()
  const [metrics] = useState(() => new DisplayMetrics())
  const [stats, setStats] = useState<DisplayStats | null>(null)
  const pending = useRef<{ id: string; startedAt: number; wasReady: boolean } | null>(null)

  const next = useCallback(() => {
    const upcoming = queue.getState().next
    if (upcoming) {
      pending.current = { id: upcoming.id, startedAt: performance.now(), wasReady: queue.isReady(upcoming) }
    }
    queue.advance()
  }, [queue])

  /** La photo du dessus est décodée et peinte : on note le temps écoulé depuis le geste. */
  const onShown = useCallback(
    (photo: PhotoCard) => {
      const started = pending.current
      if (!started || started.id !== photo.id) return
      pending.current = null
      requestAnimationFrame(() => {
        metrics.record(performance.now() - started.startedAt, started.wasReady)
        if (showMetrics) setStats(metrics.stats())
      })
    },
    [metrics],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault()
        next()
      } else if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, onClose])

  const cards = [state.current, state.next].filter((photo): photo is PhotoCard => photo !== null)

  return (
    <main className="stream">
      <button type="button" className="stream-back" onClick={onClose} aria-label="Retour à l'accueil">
        ←
      </button>
      <p className="stream-count" aria-live="polite">
        {state.remaining} photo{state.remaining > 1 ? 's' : ''} à trier
      </p>

      <button type="button" className="stream-stage" onClick={next} aria-label="Photo suivante">
        {cards.map((photo) => (
          <StreamImage
            key={photo.id}
            photo={photo}
            onTop={photo.id === state.current?.id}
            onShown={onShown}
          />
        ))}
      </button>

      {!state.current && (
        <p className="stream-message">
          {state.error
            ? 'Impossible de charger les photos. Vérifie la connexion.'
            : state.loading
              ? 'Chargement des photos…'
              : 'Aucune photo à trier pour le moment.'}
        </p>
      )}

      {showMetrics && stats && (
        <p className="stream-metrics">
          {stats.shown} photos · médiane {stats.medianMs} ms · p95 {stats.p95Ms} ms · max {stats.maxMs} ms ·
          prêtes {stats.readyRate} %
        </p>
      )}
      <p className="stream-hint">Touche la photo pour passer à la suivante</p>
    </main>
  )
}

function StreamImage({
  photo,
  onTop,
  onShown,
}: {
  photo: PhotoCard
  onTop: boolean
  onShown: (photo: PhotoCard) => void
}) {
  const ref = useRef<HTMLImageElement>(null)

  useEffect(() => {
    if (!onTop || !ref.current) return
    const image = ref.current
    // Déjà chargée (elle était affichée sous la précédente) : elle est visible tout de suite.
    if (image.complete && image.naturalWidth > 0) {
      onShown(photo)
      return
    }
    // Sinon, on attend qu'elle soit téléchargée et prête à peindre.
    image
      .decode()
      .then(() => onShown(photo))
      .catch(() => onShown(photo))
  }, [onTop, onShown, photo])

  return (
    <img
      ref={ref}
      className={onTop ? 'stream-photo on-top' : 'stream-photo'}
      src={photo.displayUrl}
      alt=""
      decoding="async"
      fetchPriority={onTop ? 'high' : 'auto'}
      draggable={false}
    />
  )
}
