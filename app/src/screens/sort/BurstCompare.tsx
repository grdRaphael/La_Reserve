import { type CSSProperties, type PointerEvent, useCallback, useEffect, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import type { BurstPicks } from './BurstSheet'

/** Près du bord (en px), la coupure s'y colle : on voit une photo entière sans viser au pixel. */
const EDGE_SNAP_PX = 14

/**
 * Le comparateur de rafale (ticket n°34, retours du 11/12). Deux photos restent immobiles,
 * séparées par une coupure toujours sous le doigt, d'un bord à l'autre de la photo.
 * Les deux photos se choisissent librement (la 1 et la 4, pas seulement des voisines) : une
 * miniature touchée prend la place de la photo la moins visible, puis on fait glisser la
 * coupure. Toucher une des deux photos comparées l'affiche en entier.
 *
 * `left` / `right` : les photos à gauche et à droite de la coupure ; `cut` : la coupure, de 0
 * (bord gauche, la photo de droite en entier) à 1 (bord droit, celle de gauche en entier).
 */
export function BurstCompare({
  photos,
  picks,
  onFocus,
}: {
  photos: PhotoCard[]
  /** Les choix faits : chaque miniature est entourée de leur couleur (retour du 11/12). */
  picks: BurstPicks
  /** La photo qui occupe le plus de place, celle à laquelle s'appliquent les choix. */
  onFocus: (index: number) => void
}) {
  const [{ left, right, cut }, setView] = useState({ left: 1, right: 0, cut: 0.5 })
  const focused = cut > 0.5 ? left : right
  const leftPhoto = photos[left]
  const rightPhoto = photos[right]

  useEffect(() => onFocus(focused), [focused, onFocus])

  /** Une miniature touchée : en entier si elle est déjà comparée, sinon à la place de l'autre. */
  const choose = useCallback((index: number) => {
    setView((view) => {
      if (index === view.left) return { ...view, cut: 1 }
      if (index === view.right) return { ...view, cut: 0 }
      const keepsLeft = view.cut > 0.5
      // La nouvelle photo remplace la moins visible, et la coupure revient au milieu si
      // elle était collée au bord (sinon on ne verrait pas la nouvelle).
      const cut = view.cut === 0 || view.cut === 1 ? 0.5 : view.cut
      return keepsLeft ? { ...view, right: index, cut } : { ...view, left: index, cut }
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

  if (!leftPhoto || !rightPhoto) return null
  return (
    <div className="burst-compare" style={{ '--ratio': ratioOf(rightPhoto) } as CSSProperties}>
      <div
        className="burst-stage"
        style={{ '--cut': `${cut * 100}%` } as CSSProperties}
        onPointerDown={(event) => onStage(event, true)}
        onPointerMove={(event) => onStage(event, false)}
      >
        <img src={rightPhoto.displayUrl} alt="" draggable={false} />
        <img className="burst-stage-next" src={leftPhoto.displayUrl} alt="" draggable={false} />
        <span className="burst-stage-tag left">{left + 1}</span>
        <span className="burst-stage-tag right">{right + 1}</span>
        <span className="burst-cut" aria-hidden="true">
          <span className="burst-cut-knob" />
        </span>
      </div>

      <div className="burst-strip still" style={{ '--count': photos.length } as CSSProperties}>
        {photos.map((photo, position) => {
          const compared = position === left || position === right
          return (
            <button
              key={photo.id}
              type="button"
              className={position === focused ? 'focus' : undefined}
              aria-label={
                compared ? `Voir la photo ${position + 1} en entier` : `Comparer la photo ${position + 1}`
              }
              aria-pressed={compared}
              onClick={() => choose(position)}
            >
              <img
                src={photo.thumbUrl}
                alt=""
                draggable={false}
                className={thumbClass(compared, picks[photo.id])}
              />
              <span className="burst-strip-number">{position + 1}</span>
            </button>
          )
        })}
      </div>
      <p className="burst-compare-hint">Touche une miniature pour la comparer à la photo affichée.</p>
    </div>
  )
}

/** Une miniature : allumée si c'est la photo vue, entourée de la couleur de son choix. */
export function thumbClass(on: boolean, pick: string | undefined): string | undefined {
  return [on ? 'on' : '', pick ?? ''].filter(Boolean).join(' ') || undefined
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
