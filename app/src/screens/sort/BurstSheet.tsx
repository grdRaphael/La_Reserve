import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { fetchBurst } from '../../lib/api'
import { openOverlay } from '../../lib/overlayHistory'
import { BurstCompare } from './BurstCompare'
import { BurstLoupe } from './BurstLoupe'
import { CheckIcon, ChevronLeftIcon, CloseIcon, StarIcon, TrashIcon } from './Icons'

type View = { mode: 'grid' } | { mode: 'compare'; ids: string[]; index: number; loupe: boolean }

/** Téléphone couché : dans le comparateur, la loupe s'ouvre d'elle-même en plein écran. */
const PHONE_LANDSCAPE = '(orientation: landscape) and (max-height: 500px)'

/**
 * Le choix fait pour une photo de la rafale (retour du 11/12). Sans choix, elle reste à trier
 * (retour du 13/12) : un groupe qui mélange deux scènes ne fait rien perdre.
 */
export type Pick = 'best' | 'keep' | 'trash'
export type BurstPicks = Record<string, Pick>

const PICKS: { pick: Pick; label: string }[] = [
  { pick: 'trash', label: 'Écarter' },
  { pick: 'keep', label: 'Garder' },
  { pick: 'best', label: 'La meilleure' },
]

/**
 * Les photos d'une rafale (ticket n°34, retours du 11 et du 12/12). D'abord une vue
 * éclatée : toutes les photos en grille, un tap coche celles à comparer (comme dans Photos).
 * Puis le comparateur (BurstCompare : les photos restent immobiles, seule la coupure bouge
 * sous le doigt), le seul écran pour voir en grand : pour chaque photo, on choisit la
 * meilleure, à garder, ou à écarter.
 * « Trier » (ou « Valider » si tout est écarté) : la meilleure devient la photo à trier, les autres gardées suivent pour être
 * triées chacune (Insta, Expo…), les écartées partiront à la corbeille avec la décision, et
 * les photos sans choix restent à trier comme les autres.
 *
 * Retours du 14/12 : « Agrandir » ouvre la loupe (BurstLoupe), où l'on zoome sans gêner la
 * coupure ; dans le comparateur, « Trier » est un gros bouton en bas, sous le pouce. Le geste
 * « retour » de l'iPhone ne ferme plus rien ici : on sort par le bouton en haut à gauche.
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
  /** Le récapitulatif avant de valider, s'il y a des photos pour la corbeille (retour du 11/12). */
  const [confirming, setConfirming] = useState(false)

  // Le geste « retour » (glisser depuis le bord) ne fait rien : il gênait la coupure et
  // ramenait à l'accueil. On sort par le bouton en haut à gauche.
  useEffect(() => openOverlay(), [])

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
      if (confirming) setConfirming(false)
      else if (view.mode === 'grid') onClose()
      else if (!view.loupe) setView({ mode: 'grid' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, confirming, onClose])

  // Téléphone couché dans le comparateur : la photo passe en plein écran, dans la loupe.
  const comparing = view.mode === 'compare'
  useEffect(() => {
    if (!comparing) return
    const query = window.matchMedia(PHONE_LANDSCAPE)
    const onTurn = () => {
      if (query.matches)
        setView((current) => (current.mode === 'compare' ? { ...current, loupe: true } : current))
    }
    onTurn()
    query.addEventListener('change', onTurn)
    return () => query.removeEventListener('change', onTurn)
  }, [comparing])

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
  const trashed = count('trash')
  // Tout écarter se valide aussi (retour du 11/12).
  const canValidate = kept > 0 || trashed > 0
  const keptPhotos = all.filter((photo) => picks[photo.id] === 'best' || picks[photo.id] === 'keep')
  const binnedPhotos = all.filter((photo) => picks[photo.id] === 'trash')
  const waitingPhotos = all.filter((photo) => !picks[photo.id])
  const validate = () => (binnedPhotos.length > 0 ? setConfirming(true) : onDone(picks, all))

  const moveTo = useCallback(
    (next: number) => setView((current) => (current.mode === 'grid' ? current : { ...current, index: next })),
    [],
  )
  // Le comparateur revient sur la photo regardée en dernier dans la loupe.
  const [compareKey, setCompareKey] = useState(0)
  const startAt = useRef(0)
  const openLoupe = () =>
    setView((current) => (current.mode === 'compare' ? { ...current, loupe: true } : current))
  const closeLoupe = (last: number) => {
    startAt.current = last
    setCompareKey((key) => key + 1)
    setView((current) => (current.mode === 'compare' ? { ...current, index: last, loupe: false } : current))
  }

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
    <div
      className={view.mode === 'grid' ? 'burst-sheet' : 'burst-sheet comparing'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="burst-title"
    >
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
        {canValidate && view.mode === 'grid' ? (
          // « Trier » quand des photos sont gardées : elles passent ensuite une par une sur
          // l'écran de tri, pour leurs tags (retours du 14/12 : « Valider » faisait croire
          // qu'elles étaient déjà rangées dans « Triées »).
          <button type="button" className="burst-done" onClick={validate}>
            {kept > 0 ? 'Trier' : 'Valider'}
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
              const binned = pick === 'trash'
              return (
                <li
                  key={photo.id}
                  className={binned ? 'binned' : undefined}
                  style={{ '--ratio': ratioOf(photo) } as CSSProperties}
                >
                  <button
                    type="button"
                    className="burst-tile"
                    onClick={() => toggle(photo.id)}
                    aria-pressed={checked}
                    aria-label={`Photo ${position + 1}, ${checked ? 'cochée pour comparer' : 'à cocher pour comparer'}`}
                  >
                    <img src={photo.thumbUrl} alt="" draggable={false} />
                  </button>
                  <PickBadge pick={pick} binned={binned} current={photo.id === currentId} />
                  <span className={checked ? 'burst-check checked' : 'burst-check'} aria-hidden="true">
                    {checked ? selected.indexOf(photo.id) + 1 : ''}
                  </span>
                </li>
              )
            })}
          </ul>
          <footer className="burst-actions">
            <p>
              {summary ??
                (selected.length > 0
                  ? 'Touche d’autres photos pour les ajouter, ou retouche-en une pour l’enlever.'
                  : 'Touche les photos à comparer, ou compare-les toutes. C’est là que tu choisis la meilleure.')}
            </p>
            <button
              type="button"
              className="burst-primary"
              disabled={selected.length === 1}
              onClick={() => {
                startAt.current = 0
                setView({
                  mode: 'compare',
                  ids: selected.length >= 2 ? selected : photos.map((p) => p.id),
                  index: 0,
                  loupe: false,
                })
              }}
            >
              {selected.length >= 2
                ? `Comparer ces ${selected.length} photos`
                : selected.length === 1
                  ? 'Choisis-en au moins une autre'
                  : 'Tout comparer'}
            </button>
          </footer>
        </>
      )}

      {view.mode !== 'grid' && shown.length > 0 && (
        <>
          <BurstCompare
            key={`${view.ids.join()}-${compareKey}`}
            photos={shown}
            picks={picks}
            start={startAt.current}
            onFocus={moveTo}
            onEnlarge={openLoupe}
          />
          <footer className="burst-actions">
            {focused && <p className="burst-picks-for">Photo {index + 1}</p>}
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
                ? `${summary}. Les photos sans choix restent à trier.`
                : 'Garde-en autant que tu veux : chacune sera triée ensuite (Insta, Expo…).'}
            </p>
            {/* Sous le pouce (retours du 14/12) ; toujours là, pour que la photo ne saute pas. */}
            <button
              type="button"
              className="burst-primary burst-validate"
              disabled={!canValidate}
              onClick={validate}
            >
              {!canValidate ? 'Choisis au moins une photo' : kept > 0 ? `Trier (${kept})` : 'Valider'}
            </button>
          </footer>
          {view.loupe && <BurstLoupe photos={shown} start={index} picks={picks} onClose={closeLoupe} />}
        </>
      )}
      {confirming && (
        <div className="burst-confirm-layer">
          <section
            className="burst-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="burst-confirm-title"
          >
            <h3 id="burst-confirm-title">
              {binnedPhotos.length === all.length
                ? `Mettre les ${binnedPhotos.length} photos à la corbeille ?`
                : binnedPhotos.length === 1
                  ? 'Mettre 1 photo à la corbeille ?'
                  : `Mettre ${binnedPhotos.length} photos à la corbeille ?`}
            </h3>
            <p>
              {binnedPhotos.length === all.length
                ? 'Toute la rafale part à la corbeille. Tu pourras les retrouver dans la corbeille.'
                : keptPhotos.length === 0
                  ? 'Elles partiront quand tu trieras la photo affichée. Tu pourras les retrouver dans la corbeille.'
                  : 'Elles partiront quand tu trieras la meilleure. Tu pourras les retrouver dans la corbeille.'}
            </p>
            <h4>
              <TrashIcon size={15} /> À la corbeille
            </h4>
            <ul className="burst-confirm-list">
              {binnedPhotos.map((photo) => (
                <li key={photo.id}>
                  <img src={photo.thumbUrl} alt="" className="trash" />
                </li>
              ))}
            </ul>
            {keptPhotos.length > 0 && (
              <h4>
                <CheckIcon size={15} /> Gardées
              </h4>
            )}
            <ul className="burst-confirm-list">
              {keptPhotos.map((photo) => (
                <li key={photo.id}>
                  <img src={photo.thumbUrl} alt="" className={picks[photo.id]} />
                  {picks[photo.id] === 'best' && (
                    <span>
                      <StarIcon size={11} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {waitingPhotos.length > 0 && (
              <>
                <h4>Restent à trier</h4>
                <ul className="burst-confirm-list">
                  {waitingPhotos.map((photo) => (
                    <li key={photo.id}>
                      <img src={photo.thumbUrl} alt="" />
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="burst-confirm-actions">
              <button type="button" className="burst-confirm-back" onClick={() => setConfirming(false)}>
                Revenir
              </button>
              <button type="button" className="burst-confirm-go" onClick={() => onDone(picks, all)}>
                Confirmer
              </button>
            </div>
          </section>
        </div>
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
