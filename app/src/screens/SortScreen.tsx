import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PhotoCard } from '../../shared/api'
import { DisplayMetrics, type DisplayStats } from '../lib/displayMetrics'
import { outbox, record } from '../lib/sortSession'
import { usePhotoQueue } from '../lib/usePhotoQueue'

const showMetrics = new URLSearchParams(window.location.search).has('mesures')

/**
 * Écran de tri (ticket n°16). Les photos arrivent dans l'ordre tiré au hasard à l'import,
 * jamais deux fois, jamais deux photos d'une même rafale à la suite. Chaque décision part
 * dans la boîte d'envoi : rien n'est perdu, même sans réseau.
 *
 * Les boutons « Écarter » et « Garder » sont provisoires : les étapes catégorie, sujet et
 * appréciation (tickets n°17 à n°19) prendront la place de « Garder ».
 *
 * Pile de cartes (leçon du spike) : la photo suivante est déjà affichée sous la photo
 * courante. Au passage, l'élément de la suivante devient la photo du dessus, sans recharger.
 */
export function SortScreen({ onClose }: { onClose: () => void }) {
  const { queue, state } = usePhotoQueue()
  const sync = useSyncExternalStore(outbox.subscribe, outbox.getState)
  const [metrics] = useState(() => new DisplayMetrics())
  const [stats, setStats] = useState<DisplayStats | null>(null)
  const pending = useRef<{ id: string; startedAt: number; wasReady: boolean } | null>(null)

  /** Décision prise pour la photo affichée : on l'enregistre, puis on passe à la suivante. */
  const decide = useCallback(
    (decision: 'keep' | 'reject') => {
      const current = queue.getState().current
      if (!current) return
      record({ type: decision === 'keep' ? 'photo.complete' : 'photo.reject', photoId: current.id })
      const upcoming = queue.getState().next
      if (upcoming) {
        pending.current = { id: upcoming.id, startedAt: performance.now(), wasReady: queue.isReady(upcoming) }
      }
      queue.complete()
    },
    [queue],
  )

  /** La photo du dessus est visible : on note le temps écoulé depuis le geste. */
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
      if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault()
        decide('keep')
      } else if (event.key === 'ArrowLeft' || event.key === 'Backspace') {
        event.preventDefault()
        decide('reject')
      } else if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decide, onClose])

  const cards = [state.current, state.next].filter((photo): photo is PhotoCard => photo !== null)
  const done = !state.current && !state.loading && !state.error && state.remaining === 0

  return (
    <main className="sort">
      <header className="sort-top">
        <button type="button" className="sort-back" onClick={onClose} aria-label="Retour à l'accueil">
          ←
        </button>
        <p className="sort-count" aria-live="polite">
          {state.remaining} photo{state.remaining > 1 ? 's' : ''} à trier
          {sync.pending > 0 && (
            <span
              role="img"
              className={sync.error ? 'sync-dot offline' : 'sync-dot'}
              title={
                sync.error
                  ? `${sync.pending} geste(s) en attente : envoi dès le retour du réseau`
                  : `${sync.pending} geste(s) en cours d'envoi`
              }
              aria-label={sync.error ? 'Hors connexion, rien n’est perdu' : 'Envoi en cours'}
            />
          )}
        </p>
      </header>

      <div className="sort-stage">
        {cards.map((photo) => (
          <SortImage key={photo.id} photo={photo} onTop={photo.id === state.current?.id} onShown={onShown} />
        ))}
        {!state.current && (
          <p className="sort-message">
            {done
              ? 'Bravo, tout est trié ! 🎉'
              : state.error
                ? 'Impossible de charger les photos. Vérifie la connexion.'
                : 'Chargement des photos…'}
          </p>
        )}
      </div>

      {showMetrics && stats && (
        <p className="sort-metrics">
          {stats.shown} photos · médiane {stats.medianMs} ms · p95 {stats.p95Ms} ms · max {stats.maxMs} ms ·
          prêtes {stats.readyRate} %
        </p>
      )}

      <footer className="sort-actions">
        <button
          type="button"
          className="sort-action reject"
          onClick={() => decide('reject')}
          disabled={!state.current}
        >
          Écarter
        </button>
        <button
          type="button"
          className="sort-action keep"
          onClick={() => decide('keep')}
          disabled={!state.current}
        >
          Garder
        </button>
      </footer>
    </main>
  )
}

function SortImage({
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
      className={onTop ? 'sort-photo on-top' : 'sort-photo'}
      src={photo.displayUrl}
      alt=""
      decoding="async"
      fetchPriority={onTop ? 'high' : 'auto'}
      draggable={false}
    />
  )
}
