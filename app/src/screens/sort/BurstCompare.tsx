import { type CSSProperties, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import type { BurstPicks } from './BurstSheet'
import { ExpandIcon } from './Icons'

/** Près du bord (en px), la coupure s'y colle : on voit une photo entière sans viser au pixel. */
const EDGE_SNAP_PX = 14
/** Un doigt posé si près du bord de l'écran déclencherait le geste « retour » de l'iPhone. */
const SCREEN_EDGE_PX = 28

/**
 * Le comparateur de rafale (ticket n°34, retours du 11/12). Deux photos restent immobiles,
 * séparées par une coupure toujours sous le doigt, d'un bord à l'autre de la photo.
 * Les deux photos se choisissent librement (la 1 et la 4, pas seulement des voisines) : on
 * compare toujours les deux dernières miniatures touchées (retour du 12/12). La nouvelle
 * arrive à droite, la précédente passe à gauche, la plus ancienne s'en va. Toucher une des
 * deux photos comparées l'affiche en entier.
 *
 * La bande (retour du 12/12) : des miniatures de taille fixe (assez grandes pour le doigt,
 * 44 points au moins) qui défilent, avec un seul sens par signal : le contour de couleur
 * est le choix fait, l'anneau blanc marque les deux photos comparées, et la pastille
 * blanche celle à laquelle s'appliquent les boutons du bas.
 *
 * `left` / `right` : les photos à gauche et à droite de la coupure ; `cut` : la coupure, de 0
 * (bord gauche, la photo de droite en entier) à 1 (bord droit, celle de gauche en entier) ;
 * `latest` : la dernière des deux touchées, celle qui reste quand une autre arrive.
 *
 * Pas de zoom ici (retours du 14/12 : zoomer gênait la coupure) : le bouton « Agrandir »
 * ouvre la loupe (BurstLoupe). La poignée reste à distance des bords de l'écran, pour que
 * la saisir ne déclenche pas le geste « retour » de l'iPhone.
 */
export function BurstCompare({
  photos,
  picks,
  start = 0,
  onFocus,
  onEnlarge,
}: {
  photos: PhotoCard[]
  /** Les choix faits : chaque miniature est entourée de leur couleur (retour du 11/12). */
  picks: BurstPicks
  /** La photo à montrer en entier au départ (au retour de la loupe, la dernière regardée). */
  start?: number
  /** La photo qui occupe le plus de place, celle à laquelle s'appliquent les choix. */
  onFocus: (index: number) => void
  /** Ouvrir la loupe plein écran sur la photo qui occupe le plus de place. */
  onEnlarge: () => void
}) {
  const [{ left, right, cut }, setView] = useState(() =>
    start > 0 && start < photos.length
      ? { left: 0, right: start, cut: 0, latest: start }
      : { left: 1, right: 0, cut: 0.5, latest: 0 },
  )
  const focused = cut > 0.5 ? left : right
  const leftPhoto = photos[left]
  const rightPhoto = photos[right]

  useEffect(() => onFocus(focused), [focused, onFocus])

  // La miniature regardée reste visible dans la bande, même avec beaucoup de photos.
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = strip.current
    const button = box?.children[focused] as HTMLElement | undefined
    if (!box || !button || box.scrollWidth <= box.clientWidth) return
    // On centre la miniature dans la bande (sans faire bouger le reste de la page).
    const offset = button.getBoundingClientRect().left - box.getBoundingClientRect().left
    box.scrollTo({
      left: box.scrollLeft + offset - (box.clientWidth - button.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }, [focused])

  /** Une miniature touchée : en entier si elle est déjà comparée, sinon comparée à la précédente. */
  const choose = useCallback((index: number) => {
    setView((view) => {
      if (index === view.left) return { ...view, cut: 1, latest: index }
      if (index === view.right) return { ...view, cut: 0, latest: index }
      // La dernière touchée passe à gauche, la nouvelle arrive à droite, coupure au milieu.
      return { left: view.latest, right: index, cut: 0.5, latest: index }
    })
  }, [])

  // Sur ordinateur : ← et → montrent en entier la photo de gauche ou de droite.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') setView((view) => ({ ...view, cut: 1 }))
      else if (event.key === 'ArrowRight') setView((view) => ({ ...view, cut: 0 }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Sur la photo : la coupure suit le doigt ; près d'un bord, elle s'y colle. */
  const onStage = (event: PointerEvent<HTMLDivElement>, starting: boolean) => {
    if (!starting && event.buttons === 0) return
    if (starting) hold(event)
    const box = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - box.left
    const fraction = x < EDGE_SNAP_PX ? 0 : x > box.width - EDGE_SNAP_PX ? 1 : x / box.width
    setView((view) => ({ ...view, cut: fraction }))
  }

  // Un doigt posé tout près du bord de l'écran : on empêche le geste « retour » de l'iPhone
  // de démarrer (la coupure, elle, suit quand même le doigt).
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const onTouch = (event: TouchEvent) => {
      const x = event.touches[0]?.clientX ?? SCREEN_EDGE_PX
      if (x < SCREEN_EDGE_PX || x > window.innerWidth - SCREEN_EDGE_PX) event.preventDefault()
    }
    element.addEventListener('touchstart', onTouch, { passive: false })
    return () => element.removeEventListener('touchstart', onTouch)
  }, [])

  if (!leftPhoto || !rightPhoto) return null
  return (
    <div className="burst-compare" style={{ '--ratio': ratioOf(rightPhoto) } as CSSProperties}>
      <div
        ref={stage}
        className="burst-stage"
        style={{ '--cut': `${cut * 100}%` } as CSSProperties}
        onPointerDown={(event) => onStage(event, true)}
        onPointerMove={(event) => onStage(event, false)}
      >
        <img src={rightPhoto.displayUrl} alt="" draggable={false} />
        <img className="burst-stage-next" src={leftPhoto.displayUrl} alt="" draggable={false} />
        <span className="burst-stage-tag left">{left + 1}</span>
        <span className="burst-stage-tag right">{right + 1}</span>
        <span className="burst-cut" aria-hidden="true" />
        <span className="burst-cut-knob" aria-hidden="true" />
        <button
          type="button"
          className="burst-enlarge glass"
          aria-label="Agrandir pour zoomer"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onEnlarge}
        >
          <ExpandIcon />
        </button>
      </div>

      <div className="burst-strip" ref={strip}>
        {photos.map((photo, position) => {
          const compared = position === left || position === right
          return (
            <button
              key={photo.id}
              type="button"
              className={
                [compared ? 'compared' : '', position === focused ? 'focus' : ''].filter(Boolean).join(' ') ||
                undefined
              }
              aria-label={
                compared ? `Voir la photo ${position + 1} en entier` : `Comparer la photo ${position + 1}`
              }
              aria-pressed={compared}
              onClick={() => choose(position)}
            >
              <img src={photo.thumbUrl} alt="" draggable={false} className={picks[photo.id]} />
              <span className="burst-strip-number">{position + 1}</span>
            </button>
          )
        })}
      </div>
      <p className="burst-compare-hint">Touche une miniature : elle se compare à la précédente.</p>
    </div>
  )
}

/** Le doigt reste attaché à la zone même s'il en sort (sans effet s'il n'est plus posé). */
function hold(event: PointerEvent<HTMLElement>) {
  try {
    event.currentTarget.setPointerCapture(event.pointerId)
  } catch {
    // Pointeur déjà levé : rien à retenir.
  }
}

function ratioOf(photo: { width: number; height: number }): number {
  return photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
}
