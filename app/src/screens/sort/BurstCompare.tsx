import { type CSSProperties, type PointerEvent, useCallback, useEffect, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import type { BurstPicks } from './BurstSheet'

/** Près du bord (en px), la coupure s'y colle : on voit une photo entière sans viser au pixel. */
const EDGE_SNAP_PX = 14

/**
 * Le comparateur de rafale (ticket n°34, retour du 11/12 : la barre ne suivait pas le doigt
 * jusqu'au bord). Les photos restent immobiles et une coupure les sépare :
 * - sur la photo, la coupure est toujours sous le doigt, d'un bord à l'autre : à gauche la
 *   photo suivante, à droite la précédente ;
 * - en dessous, une bande de miniatures sert de curseur précis : le repère posé sur une
 *   miniature montre cette photo en entier, entre deux il les coupe.
 *
 * `pair` : la paire comparée (les photos pair et pair + 1) ; `cut` : la coupure, de 0 (bord
 * gauche, la photo pair en entier) à 1 (bord droit, la photo pair + 1 en entier).
 */
export function BurstCompare({
  photos,
  picks,
  onFocus,
}: {
  photos: PhotoCard[]
  /** Les choix faits : chaque miniature est entourée de leur couleur (retour du 11/12). */
  picks: BurstPicks
  /** La photo qui occupe le plus de place, celle que « Choisir celle-ci » retiendra. */
  onFocus: (index: number) => void
}) {
  const last = photos.length - 1
  const [{ pair, cut }, setView] = useState({ pair: 0, cut: 0 })
  const p = pair + cut
  const focused = Math.min(last, cut >= 0.5 ? pair + 1 : pair)
  /** Une position sur toute la rafale (0 … n − 1), venue de la bande ou des flèches. */
  const goTo = useCallback(
    (position: number) => {
      const clamped = Math.max(0, Math.min(last, position))
      const nextPair = Math.max(0, Math.min(Math.ceil(clamped) - 1, last - 1))
      setView({ pair: nextPair, cut: Math.max(0, Math.min(1, clamped - nextPair)) })
    },
    [last],
  )
  const before = photos[pair]
  const after = photos[pair + 1]

  useEffect(() => onFocus(focused), [focused, onFocus])

  // Sur ordinateur : les flèches passent d'une photo entière à l'autre.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') goTo(focused + 1)
      else if (event.key === 'ArrowLeft') goTo(focused - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focused, goTo])

  /** Sur la photo : la paire reste celle du début du geste, la coupure suit le doigt. */
  const onStage = (event: PointerEvent<HTMLDivElement>, starting: boolean) => {
    if (!starting && event.buttons === 0) return
    if (starting) hold(event)
    const box = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - box.left
    const fraction = x < EDGE_SNAP_PX ? 0 : x > box.width - EDGE_SNAP_PX ? 1 : x / box.width
    if (last >= 1) setView({ pair, cut: fraction })
  }

  /** Sur la bande : chaque miniature est un arrêt, la position suit le doigt entre elles. */
  const onStrip = (event: PointerEvent<HTMLDivElement>, starting: boolean) => {
    if (!starting && event.buttons === 0) return
    if (starting) hold(event)
    const box = event.currentTarget.getBoundingClientRect()
    const slot = box.width / photos.length
    goTo((event.clientX - box.left) / slot - 0.5)
  }

  if (!before) return null
  return (
    <div className="burst-compare" style={{ '--ratio': ratioOf(before) } as CSSProperties}>
      <div
        className="burst-stage"
        style={{ '--cut': `${cut * 100}%` } as CSSProperties}
        onPointerDown={(event) => onStage(event, true)}
        onPointerMove={(event) => onStage(event, false)}
      >
        <img src={before.displayUrl} alt="" draggable={false} />
        {after && (
          <>
            <img className="burst-stage-next" src={after.displayUrl} alt="" draggable={false} />
            <span className="burst-stage-tag left">{pair + 2}</span>
            <span className="burst-stage-tag right">{pair + 1}</span>
            <span className="burst-cut" aria-hidden="true">
              <span className="burst-cut-knob" />
            </span>
          </>
        )}
      </div>

      <div
        className="burst-strip"
        role="slider"
        tabIndex={0}
        aria-label="Passer d’une photo à l’autre"
        aria-valuemin={1}
        aria-valuemax={photos.length}
        aria-valuenow={focused + 1}
        aria-valuetext={`Photo ${focused + 1} sur ${photos.length}`}
        style={{ '--count': photos.length, '--at': (p + 0.5) / photos.length } as CSSProperties}
        onPointerDown={(event) => onStrip(event, true)}
        onPointerMove={(event) => onStrip(event, false)}
      >
        {photos.map((photo, position) => (
          <img
            key={photo.id}
            src={photo.thumbUrl}
            alt=""
            draggable={false}
            className={thumbClass(position === focused, picks[photo.id])}
          />
        ))}
        <span className="burst-strip-handle" aria-hidden="true" />
      </div>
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
