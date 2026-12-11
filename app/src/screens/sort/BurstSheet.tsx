import type { EmblaCarouselType } from 'embla-carousel'
import useEmblaCarousel from 'embla-carousel-react'
import { type CSSProperties, useCallback, useEffect, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { fetchBurst } from '../../lib/api'
import { ChevronLeftIcon, CloseIcon, StarIcon } from './Icons'

type View = { mode: 'grid' } | { mode: 'viewer' | 'compare'; ids: string[]; index: number }

/**
 * Les photos d'une rafale (ticket n°34, retour du 11/12). D'abord une vue éclatée : toutes
 * les photos en grille ; un tap en ouvre une dans un visionneur, et on peut en cocher
 * plusieurs pour les comparer. Le comparateur reprend le geste de l'app Picnic : les photos
 * restent immobiles, seule la séparation avance sous le doigt, et les différences sautent
 * aux yeux. On y choisit la meilleure : elle devient la photo à trier, et les autres partent
 * à la corbeille avec la décision.
 */
export function BurstSheet({
  burstId,
  currentId,
  bestId,
  onChoose,
  onClose,
}: {
  burstId: string
  /** La photo affichée sur l'écran de tri. */
  currentId: string
  /** La meilleure déjà choisie, s'il y en a une. */
  bestId: string | null
  onChoose: (best: PhotoCard, all: PhotoCard[]) => void
  onClose: () => void
}) {
  const [photos, setPhotos] = useState<PhotoCard[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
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

  const all = photos ?? []
  const shown = view.mode === 'grid' ? [] : view.ids.flatMap((id) => all.filter((photo) => photo.id === id))
  const index = view.mode === 'grid' ? 0 : view.index
  const focused = shown[index] ?? null
  const span = timeSpan(all)
  const columns = Math.min(4, Math.ceil(Math.sqrt(all.length)))

  const choose = (photo: PhotoCard) => onChoose(photo, all)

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
        <span className="burst-bar-side" />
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
              return (
                <li key={photo.id} style={{ '--ratio': ratioOf(photo) } as CSSProperties}>
                  <button
                    type="button"
                    className="burst-tile"
                    onClick={() => setView({ mode: 'viewer', ids: photos.map((p) => p.id), index: position })}
                    aria-label={`Voir la photo ${position + 1}`}
                  >
                    <img src={photo.thumbUrl} alt="" draggable={false} />
                  </button>
                  {photo.id === bestId ? (
                    <span className="burst-badge best">
                      <StarIcon size={13} /> La meilleure
                    </span>
                  ) : (
                    photo.id === currentId && <span className="burst-badge">Affichée</span>
                  )}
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
              {selected.length >= 2
                ? 'Glisse d’une photo à l’autre : elles restent immobiles, les différences sautent aux yeux.'
                : 'Coche les photos à comparer, ou compare-les toutes.'}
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
          <BurstCarousel
            key={`${view.mode}-${view.ids.join()}`}
            photos={shown}
            startIndex={view.index}
            current={view.index}
            still={view.mode === 'compare'}
            onIndex={(next) =>
              setView((current) => (current.mode === 'grid' ? current : { ...current, index: next }))
            }
          />
          <footer className="burst-actions">
            {focused && (
              <button
                type="button"
                className={focused.id === bestId ? 'burst-primary chosen' : 'burst-primary'}
                onClick={() => choose(focused)}
              >
                <StarIcon size={18} /> {focused.id === bestId ? 'C’est la meilleure' : 'Choisir celle-ci'}
              </button>
            )}
            <p>Les autres partiront à la corbeille quand tu trieras la meilleure.</p>
          </footer>
        </>
      )}
    </div>
  )
}

/**
 * Le carrousel du visionneur et du comparateur (Embla Carousel). En comparaison (`still`),
 * chaque image est décalée à l'inverse de sa diapositive : elle ne bouge pas à l'écran, et
 * seule la coupure entre deux photos se déplace (l'exemple « parallax » d'Embla, poussé à
 * fond).
 */
function BurstCarousel({
  photos,
  startIndex,
  current,
  still,
  onIndex,
}: {
  photos: PhotoCard[]
  startIndex: number
  current: number
  still: boolean
  onIndex: (index: number) => void
}) {
  const [viewportRef, embla] = useEmblaCarousel({ startIndex, skipSnaps: false, containScroll: false })

  const holdStill = useCallback((api: EmblaCarouselType) => {
    const viewport = api.rootNode().getBoundingClientRect()
    for (const slide of api.slideNodes()) {
      const frame = slide.querySelector<HTMLElement>('.burst-frame')
      const layer = slide.querySelector<HTMLElement>('.burst-layer')
      if (!frame || !layer) continue
      // Le cadre suit sa diapositive ; l'image, décalée d'autant à l'inverse, reste en place.
      layer.style.setProperty('--shift', `${viewport.left - frame.getBoundingClientRect().left}px`)
    }
  }, [])

  useEffect(() => {
    if (!embla) return
    const select = () => onIndex(embla.selectedScrollSnap())
    embla.on('select', select)
    if (still) {
      holdStill(embla)
      embla.on('scroll', holdStill).on('reInit', holdStill).on('resize', holdStill)
    }
    return () => {
      embla.off('select', select)
      embla.off('scroll', holdStill).off('reInit', holdStill).off('resize', holdStill)
    }
  }, [embla, still, holdStill, onIndex])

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
    <div
      className={still ? 'burst-carousel still' : 'burst-carousel'}
      style={{ '--ratio': ratioOf(photos[0]) } as CSSProperties}
    >
      <div className="burst-viewport" ref={viewportRef}>
        <div className="burst-track">
          {photos.map((photo) => (
            <div className="burst-slide" key={photo.id}>
              <div className="burst-frame">
                <div className="burst-layer">
                  <img src={photo.displayUrl} alt="" draggable={false} />
                </div>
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
