import { type CSSProperties, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { type CompareZoom, clampZoom, NO_ZOOM, pinchZoom, toggleZoom, zoomAt } from '../../lib/compareZoom'
import type { BurstPicks } from './BurstSheet'

/** Près du bord (en px), la coupure s'y colle : on voit une photo entière sans viser au pixel. */
const EDGE_SNAP_PX = 14
/** Deux taps plus rapprochés que ça (en ms et en px) font un double-tap. */
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_PX = 30

type Touch = { x: number; y: number }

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
 * Le zoom (retours du 14/12) : pincer à deux doigts, ou toucher deux fois, zoome les deux
 * photos au même endroit, pour voir laquelle est la plus nette. Un doigt garde la coupure ;
 * deux doigts zooment et déplacent. Le zoom reste quand on change de photos comparées : on
 * regarde le même détail sur toute la rafale. Sur ordinateur : la molette ou le pavé tactile.
 * Téléphone couché : la photo prend toute la hauteur de l'écran, la bande se met debout à
 * côté, et les boutons de choix reviennent quand on remet le téléphone droit (styles.css).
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
  const [{ left, right, cut }, setView] = useState({ left: 1, right: 0, cut: 0.5, latest: 0 })
  const focused = cut > 0.5 ? left : right
  const leftPhoto = photos[left]
  const rightPhoto = photos[right]
  const [zoom, setZoom] = useState<CompareZoom>(NO_ZOOM)
  const zoomed = zoom.scale > 1.01

  useEffect(() => onFocus(focused), [focused, onFocus])

  // La miniature regardée reste visible dans la bande, même avec beaucoup de photos.
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = strip.current
    const button = box?.children[focused] as HTMLElement | undefined
    if (!box || !button) return
    // On centre la miniature dans la bande (sans faire bouger le reste de la page). À
    // l'horizontale, la bande est debout sur le côté de la photo : on la fait défiler en hauteur.
    const from = box.getBoundingClientRect()
    const at = button.getBoundingClientRect()
    if (box.scrollHeight > box.clientHeight) {
      box.scrollTo({
        top: box.scrollTop + at.top - from.top - (box.clientHeight - button.offsetHeight) / 2,
        behavior: 'smooth',
      })
    } else if (box.scrollWidth > box.clientWidth) {
      box.scrollTo({
        left: box.scrollLeft + at.left - from.left - (box.clientWidth - button.offsetWidth) / 2,
        behavior: 'smooth',
      })
    }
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

  // Les doigts posés sur la photo, et le geste en cours : la coupure (un doigt), le pincement
  // (deux doigts : il dure jusqu'à ce que tous les doigts soient levés) ou un double-tap.
  const stage = useRef<HTMLDivElement>(null)
  const touches = useRef(new Map<number, Touch>())
  const gesture = useRef<'cut' | 'pinch' | 'tap' | null>(null)
  const pinchStart = useRef<{ zoom: CompareZoom; middle: Touch; distance: number } | null>(null)
  const lastTap = useRef<{ at: number; x: number; y: number; cut: number } | null>(null)
  const cutBefore = useRef(cut)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  const pointIn = (element: HTMLElement, event: { clientX: number; clientY: number }): Touch => {
    const box = element.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  /** La coupure suit le doigt ; près d'un bord, elle s'y colle. */
  const moveCut = (element: HTMLElement, x: number) => {
    const width = element.clientWidth
    const fraction = x < EDGE_SNAP_PX ? 0 : x > width - EDGE_SNAP_PX ? 1 : x / width
    setView((view) => ({ ...view, cut: fraction }))
  }

  const pinchFrom = (list: Touch[]) => {
    const [a, b] = list as [Touch, Touch]
    return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    const element = event.currentTarget
    hold(event)
    const point = pointIn(element, event)
    touches.current.set(event.pointerId, point)
    if (touches.current.size === 1) {
      const previous = lastTap.current
      const now = event.timeStamp
      if (
        previous &&
        now - previous.at < DOUBLE_TAP_MS &&
        Math.hypot(point.x - previous.x, point.y - previous.y) < DOUBLE_TAP_PX
      ) {
        // Double-tap : zoom sur le point touché (ou retour), et la coupure revient où elle était.
        lastTap.current = null
        gesture.current = 'tap'
        setView((view) => ({ ...view, cut: previous.cut }))
        setZoom((current) => toggleZoom(current, point, sizeOf(element)))
        return
      }
      // La coupure d'avant ce doigt : on y revient si c'est un double-tap ou un pincement.
      cutBefore.current = cut
      lastTap.current = { at: now, x: point.x, y: point.y, cut }
      gesture.current = 'cut'
      moveCut(element, point.x)
      return
    }
    if (touches.current.size === 2) {
      // Le deuxième doigt arrive : c'est un pincement, la coupure reprend sa place d'avant.
      gesture.current = 'pinch'
      lastTap.current = null
      setView((view) => ({ ...view, cut: cutBefore.current }))
      pinchStart.current = { zoom: zoomRef.current, ...pinchFrom([...touches.current.values()]) }
    }
  }

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!touches.current.has(event.pointerId)) return
    const element = event.currentTarget
    const point = pointIn(element, event)
    touches.current.set(event.pointerId, point)
    if (gesture.current === 'cut' && touches.current.size === 1) moveCut(element, point.x)
    else if (gesture.current === 'pinch' && touches.current.size >= 2 && pinchStart.current) {
      const { middle, distance } = pinchFrom([...touches.current.values()])
      setZoom(pinchZoom(pinchStart.current, middle, distance, sizeOf(element)))
    }
  }

  const onUp = (event: PointerEvent<HTMLDivElement>) => {
    touches.current.delete(event.pointerId)
    if (touches.current.size === 0) {
      gesture.current = null
      pinchStart.current = null
    }
  }

  // Le téléphone tourne et la photo change de taille : le zoom garde le même détail en vue.
  useEffect(() => {
    const element = stage.current
    if (!element) return
    let size = sizeOf(element)
    const observer = new ResizeObserver(() => {
      const next = sizeOf(element)
      if (size.width > 0 && size.height > 0 && (next.width !== size.width || next.height !== size.height)) {
        const ratio = { x: next.width / size.width, y: next.height / size.height }
        setZoom((current) => clampZoom({ ...current, x: current.x * ratio.x, y: current.y * ratio.y }, next))
      }
      size = next
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Sur ordinateur : la molette (ou le pincement du pavé tactile) zoome sous la souris.
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = element.getBoundingClientRect()
      const point = { x: event.clientX - box.left, y: event.clientY - box.top }
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002))
      setZoom((current) => zoomAt(current, point, current.scale * factor, sizeOf(element)))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  })

  if (!leftPhoto || !rightPhoto) return null
  return (
    <div className="burst-compare" style={{ '--ratio': ratioOf(rightPhoto) } as CSSProperties}>
      <div
        ref={stage}
        className={zoomed ? 'burst-stage zoomed' : 'burst-stage'}
        style={
          {
            '--cut': `${cut * 100}%`,
            '--zoom': `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
          } as CSSProperties
        }
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div className="burst-layer">
          <img src={rightPhoto.displayUrl} alt="" draggable={false} />
        </div>
        <div className="burst-layer burst-stage-next">
          <img src={leftPhoto.displayUrl} alt="" draggable={false} />
        </div>
        <span className="burst-stage-tag left">{left + 1}</span>
        <span className="burst-stage-tag right">{right + 1}</span>
        <span className="burst-cut" aria-hidden="true">
          <span className="burst-cut-knob" />
        </span>
        {zoomed && (
          <button
            type="button"
            className="burst-unzoom glass"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => setZoom(NO_ZOOM)}
          >
            ×{zoom.scale.toFixed(1).replace('.', ',')} · Dézoomer
          </button>
        )}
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
      <p className="burst-compare-hint">
        Touche une miniature pour la comparer · pince ou touche deux fois la photo pour zoomer
      </p>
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

/** La taille de la zone des photos, pour les calculs du zoom. */
function sizeOf(element: HTMLElement) {
  return { width: element.clientWidth, height: element.clientHeight }
}

function ratioOf(photo: { width: number; height: number }): number {
  return photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
}
