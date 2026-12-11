import useEmblaCarousel from 'embla-carousel-react'
import { type CSSProperties, useCallback, useEffect, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { fetchBurst } from '../../lib/api'
import { BurstCompare } from './BurstCompare'
import { CheckIcon, ChevronLeftIcon, CloseIcon, StarIcon, TrashIcon } from './Icons'

type View = { mode: 'grid' } | { mode: 'viewer' | 'compare'; ids: string[]; index: number }

/** Le choix fait pour une photo de la rafale (retour du 11/12). Sans choix : corbeille. */
export type Pick = 'best' | 'keep' | 'trash'
export type BurstPicks = Record<string, Pick>

const PICKS: { pick: Pick; label: string }[] = [
  { pick: 'trash', label: 'Écarter' },
  { pick: 'keep', label: 'Garder' },
  { pick: 'best', label: 'La meilleure' },
]

/**
 * Les photos d'une rafale (ticket n°34, retours du 11/12). D'abord une vue éclatée : toutes
 * les photos en grille ; un tap en ouvre une dans un visionneur, et on peut en cocher
 * plusieurs pour les comparer (BurstCompare : les photos restent immobiles, seule la coupure
 * bouge sous le doigt). Pour chaque photo, on choisit : la meilleure, à garder, ou à écarter.
 * « Valider » : la meilleure devient la photo à trier, les autres gardées suivent pour être
 * triées chacune (Insta, Expo…), et le reste partira à la corbeille avec la décision.
 */
export function BurstSheet({
  burstId,
  currentId,
  initial,
  onDone,
  onClose,
}: {
  burstId: string
  /** La photo affichée sur l'écran de tri. */
  currentId: string
  /** Les choix déjà faits, si on rouvre la rafale avant d'avoir trié la meilleure. */
  initial: BurstPicks | null
  onDone: (picks: BurstPicks, all: PhotoCard[]) => void
  onClose: () => void
}) {
  const [photos, setPhotos] = useState<PhotoCard[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [picks, setPicks] = useState<BurstPicks>(initial ?? {})
  const [view, setView] = useState<View>({ mode: 'grid' })

  useEffect(() => {
    let live = true
    fetchBurst(burstId)
      .then(({ photos: found }) => {
        if (live) setPhotos(found)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [burstId])

  // Échap : on revient à la grille, puis on ferme.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (view.mode === 'grid') onClose()
      else setView({ mode: 'grid' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view.mode, onClose])

  const toggle = (id: string) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]))

  /** Un seul choix par photo (le même une deuxième fois l'enlève), une seule meilleure. */
  const pickFor = (id: string, pick: Pick) =>
    setPicks((current) => {
      const next: BurstPicks = {}
      for (const [other, value] of Object.entries(current)) {
        if (other !== id) next[other] = pick === 'best' && value === 'best' ? 'keep' : value
      }
      if (current[id] !== pick) next[id] = pick
      return next
    })

  const all = photos ?? []
  const shown = view.mode === 'grid' ? [] : view.ids.flatMap((id) => all.filter((photo) => photo.id === id))
  const index = view.mode === 'grid' ? 0 : view.index
  const focused = shown[index] ?? null
  const span = timeSpan(all)
  const columns = Math.min(4, Math.ceil(Math.sqrt(all.length)))
  const count = (pick: Pick) => all.filter((photo) => picks[photo.id] === pick).length
  const kept = count('best') + count('keep')
  const trashed = all.length - kept
  const canValidate = kept > 0

  const moveTo = useCallback(
    (next: number) => setView((current) => (current.mode === 'grid' ? current : { ...current, index: next })),
    [],
  )

  const summary = canValidate
    ? [
        count('best') > 0 ? '⭐ la meilleure' : '',
        count('keep') > 0 ? `${count('keep')} gardée${count('keep') > 1 ? 's' : ''}` : '',
        trashed > 0 ? `${trashed} à la corbeille` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : null

  return (
    <div className="burst-sheet" role="dialog" aria-modal="true" aria-labelledby="burst-title">
      <header className="burst-bar">
        {view.mode === 'grid' ? (
          <button type="button" className="glass-round" onClick={onClose} aria-label="Fermer">
            <CloseIcon />
          </button>
        ) : (
          <button
            type="button"
            className="glass-round"
            onClick={() => setView({ mode: 'grid' })}
            aria-label="Revenir à toutes les photos"
          >
            <ChevronLeftIcon />
          </button>
        )}
        <div className="burst-title">
          <h2 id="burst-title">{view.mode === 'compare' ? 'Comparer' : 'Photos similaires'}</h2>
          <p>
            {view.mode === 'grid'
              ? photos
                ? `${photos.length} photos${span ? ` · prises en ${span}` : ''}`
                : ' '
              : `${index + 1} / ${shown.length}`}
          </p>
        </div>
        {canValidate ? (
          <button type="button" className="burst-done" onClick={() => onDone(picks, all)}>
            Valider
          </button>
        ) : (
          <span className="burst-bar-side" />
        )}
      </header>

      {failed && <p className="burst-empty">Impossible de charger les photos. Vérifie la connexion.</p>}
      {photos && photos.length < 2 && !failed && (
        <p className="burst-empty">Les autres photos de cette rafale sont déjà triées.</p>
      )}

      {view.mode === 'grid' && photos && photos.length >= 2 && (
        <>
          <ul
            className="burst-grid"
            style={
              {
                // Sur ordinateur : une grille à peu près carrée (voir styles.css).
                '--columns': columns,
                '--grid-ratio': (ratioOf(photos[0]) * columns) / Math.ceil(photos.length / columns),
              } as CSSProperties
            }
          >
            {photos.map((photo, position) => {
              const checked = selected.includes(photo.id)
              const pick = picks[photo.id]
              const binned = pick === 'trash' || (canValidate && !pick)
              return (
                <li
                  key={photo.id}
                  className={binned ? 'binned' : undefined}
                  style={{ '--ratio': ratioOf(photo) } as CSSProperties}
                >
                  <button
                    type="button"
                    className="burst-tile"
                    onClick={() => setView({ mode: 'viewer', ids: photos.map((p) => p.id), index: position })}
                    aria-label={`Voir la photo ${position + 1}`}
                  >
                    <img src={photo.thumbUrl} alt="" draggable={false} />
                  </button>
                  <PickBadge pick={pick} binned={binned} current={photo.id === currentId} />
                  <button
                    type="button"
                    className={checked ? 'burst-check checked' : 'burst-check'}
                    aria-pressed={checked}
                    aria-label={checked ? 'Ne plus comparer cette photo' : 'Comparer cette photo'}
                    onClick={() => toggle(photo.id)}
                  >
                    {checked ? selected.indexOf(photo.id) + 1 : ''}
                  </button>
                </li>
              )
            })}
          </ul>
          <footer className="burst-actions">
            <p>
              {summary ??
                (selected.length >= 2
                  ? 'Glisse le doigt sur la photo : la coupure le suit, les différences sautent aux yeux.'
                  : 'Ouvre une photo pour la garder, l’écarter ou en faire la meilleure. Coche-en plusieurs pour les comparer.')}
            </p>
            <button
              type="button"
              className="burst-primary"
              onClick={() =>
                setView({
                  mode: 'compare',
                  ids: selected.length >= 2 ? selected : photos.map((p) => p.id),
                  index: 0,
                })
              }
            >
              {selected.length >= 2 ? `Comparer ces ${selected.length} photos` : 'Tout comparer'}
            </button>
          </footer>
        </>
      )}

      {view.mode !== 'grid' && shown.length > 0 && (
        <>
          {view.mode === 'compare' ? (
            <BurstCompare key={view.ids.join()} photos={shown} onFocus={moveTo} />
          ) : (
            <BurstCarousel
              key={view.ids.join()}
              photos={shown}
              startIndex={view.index}
              current={view.index}
              onIndex={moveTo}
            />
          )}
          <footer className="burst-actions">
            {focused && (
              <fieldset className="burst-picks" aria-label={`Photo ${index + 1}`}>
                {PICKS.map(({ pick, label }) => (
                  <button
                    key={pick}
                    type="button"
                    className={`burst-pick ${pick}`}
                    aria-pressed={picks[focused.id] === pick}
                    onClick={() => pickFor(focused.id, pick)}
                  >
                    {pick === 'trash' ? (
                      <TrashIcon size={18} />
                    ) : pick === 'keep' ? (
                      <CheckIcon size={18} />
                    ) : (
                      <StarIcon size={18} />
                    )}
                    {label}
                  </button>
                ))}
              </fieldset>
            )}
            <p>
              {summary
                ? `${summary}. Les photos sans choix iront aussi à la corbeille.`
                : 'Garde-en autant que tu veux : chacune sera triée ensuite (Insta, Expo…).'}
            </p>
          </footer>
        </>
      )}
    </div>
  )
}

/** Le badge d'une miniature : le choix fait, sinon « Affichée » pour la photo de l'écran de tri. */
function PickBadge({ pick, binned, current }: { pick: Pick | undefined; binned: boolean; current: boolean }) {
  if (pick === 'best')
    return (
      <span className="burst-badge best">
        <StarIcon size={13} /> La meilleure
      </span>
    )
  if (pick === 'keep')
    return (
      <span className="burst-badge keep">
        <CheckIcon size={13} /> Gardée
      </span>
    )
  if (binned)
    return (
      <span className="burst-badge trash">
        <TrashIcon size={13} /> Corbeille
      </span>
    )
  return current ? <span className="burst-badge">Affichée</span> : null
}

/** Le carrousel du visionneur (Embla Carousel) : on glisse d'une photo à l'autre. */
function BurstCarousel({
  photos,
  startIndex,
  current,
  onIndex,
}: {
  photos: PhotoCard[]
  startIndex: number
  current: number
  onIndex: (index: number) => void
}) {
  const [viewportRef, embla] = useEmblaCarousel({ startIndex, skipSnaps: false, containScroll: false })

  useEffect(() => {
    if (!embla) return
    const select = () => onIndex(embla.selectedScrollSnap())
    embla.on('select', select)
    return () => {
      embla.off('select', select)
    }
  }, [embla, onIndex])

  // Sur ordinateur : les flèches passent d'une photo à l'autre.
  useEffect(() => {
    if (!embla) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') embla.scrollNext()
      else if (event.key === 'ArrowLeft') embla.scrollPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [embla])

  return (
    <div className="burst-carousel" style={{ '--ratio': ratioOf(photos[0]) } as CSSProperties}>
      <div className="burst-viewport" ref={viewportRef}>
        <div className="burst-track">
          {photos.map((photo) => (
            <div className="burst-slide" key={photo.id}>
              <div className="burst-frame">
                <img src={photo.displayUrl} alt="" draggable={false} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {photos.length > 1 && (
        <div className="burst-dots" aria-hidden="true">
          {photos.map((photo, position) => (
            <span key={photo.id} className={position === current ? 'on' : undefined} />
          ))}
        </div>
      )}
    </div>
  )
}

function ratioOf(photo: { width: number; height: number } | undefined): number {
  return photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
}

/** Durée de la rafale, de la première à la dernière photo : « 3 s », « 1 min 10 ». */
export function timeSpan(photos: { takenAt: string | null }[]): string | null {
  const times = photos
    .flatMap((photo) => (photo.takenAt ? [Date.parse(photo.takenAt)] : []))
    .filter(Number.isFinite)
  if (times.length < 2) return null
  const seconds = Math.round((Math.max(...times) - Math.min(...times)) / 1000)
  if (seconds < 1) return 'moins d’une seconde'
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest > 0 ? `${minutes} min ${String(rest).padStart(2, '0')}` : `${minutes} min`
}
