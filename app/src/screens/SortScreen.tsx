import { type CSSProperties, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PhotoCard } from '../../shared/api'
import { CATEGORIES, type Category } from '../../shared/catalog'
import { DisplayMetrics, type DisplayStats } from '../lib/displayMetrics'
import { type Decision, gesturesFor, nextCheer } from '../lib/sortFlow'
import { outbox, record } from '../lib/sortSession'
import { playPop, playWhoosh, unlockAudio, vibrate } from '../lib/sound'
import { usePhotoQueue } from '../lib/usePhotoQueue'

const showMetrics = new URLSearchParams(window.location.search).has('mesures')

type Feedback = { key: number; emoji: string; text: string; color: string }

/**
 * Écran de tri (tickets n°16 et n°17). Les photos arrivent dans l'ordre tiré au hasard à
 * l'import, jamais deux fois, jamais deux photos d'une même rafale à la suite. Chaque
 * décision part dans la boîte d'envoi : rien n'est perdu, même sans réseau.
 *
 * Étape 1 : la catégorie, en un tap (6 grosses cibles au pouce), avec un retour immédiat :
 * petit son, mot d'encouragement, vibration là où elle existe. Les étapes sujet et
 * appréciation (tickets n°18 et n°19) viendront s'insérer après.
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
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  /** Décision prise pour la photo affichée : retour immédiat, enregistrement, photo suivante. */
  const decide = useCallback(
    (decision: Decision) => {
      const current = queue.getState().current
      if (!current) return
      unlockAudio()
      if (decision.kind === 'category') {
        const category = CATEGORIES.find((c) => c.id === decision.category)
        playPop(1 + Math.random() * 0.25)
        vibrate()
        setFeedback((previous) => ({
          key: (previous?.key ?? 0) + 1,
          emoji: category?.emoji ?? '✨',
          text: nextCheer(previous?.text ?? null),
          color: category?.color ?? '#F2A93B',
        }))
      } else {
        playWhoosh()
      }
      for (const gesture of gesturesFor(current.id, decision)) record(gesture)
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
      // Au clavier (ordinateur) : 1 à 6 pour la catégorie, ← ou Retour arrière pour écarter.
      const category = CATEGORIES[Number(event.key) - 1]
      if (category && /^[1-9]$/.test(event.key)) {
        event.preventDefault()
        decide({ kind: 'category', category: category.id })
      } else if (event.key === 'ArrowLeft' || event.key === 'Backspace') {
        event.preventDefault()
        decide({ kind: 'reject' })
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
        {feedback && (
          <p
            key={feedback.key}
            className="sort-cheer"
            style={{ '--cheer-color': feedback.color } as CSSProperties}
          >
            <span aria-hidden="true">{feedback.emoji}</span> {feedback.text}
          </p>
        )}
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

      <footer className="sort-step">
        <p className="sort-question">Qu'est-ce qu'on voit ?</p>
        <div className="category-grid">
          {CATEGORIES.map((category, index) => (
            <CategoryButton
              key={category.id}
              category={category}
              shortcut={index + 1}
              disabled={!state.current}
              onPick={() => decide({ kind: 'category', category: category.id })}
            />
          ))}
        </div>
        <button
          type="button"
          className="sort-reject"
          onClick={() => decide({ kind: 'reject' })}
          disabled={!state.current}
        >
          Écarter cette photo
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

function CategoryButton({
  category,
  shortcut,
  disabled,
  onPick,
}: {
  category: Category
  shortcut: number
  disabled: boolean
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className="category-button"
      style={{ '--category-color': category.color } as CSSProperties}
      onClick={onPick}
      disabled={disabled}
      aria-keyshortcuts={String(shortcut)}
    >
      <span className="category-emoji" aria-hidden="true">
        {category.emoji}
      </span>
      <span className="category-label">{category.label}</span>
    </button>
  )
}
