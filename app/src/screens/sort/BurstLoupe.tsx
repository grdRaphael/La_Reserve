import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import {
  type CompareZoom,
  clampZoom,
  containBox,
  NO_ZOOM,
  panZoom,
  pinchZoom,
  toggleZoom,
  zoomAt,
} from '../../lib/compareZoom'
import type { BurstPicks } from './BurstSheet'
import { ChevronLeftIcon } from './Icons'

/** Deux taps plus rapprochés que ça (en ms et en px) font un double-tap. */
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_PX = 30
/** Un doigt qui bouge moins que ça (en px) a touché, pas glissé. */
const TAP_SLOP_PX = 8
/** Un doigt posé si près du bord de l'écran déclencherait le geste « retour » de l'iPhone. */
const SCREEN_EDGE_PX = 24

type Point = { x: number; y: number }
type Size = { width: number; height: number }

/**
 * La loupe du comparateur (retours du 14/12) : la photo seule sur tout l'écran, sans coupure
 * ni boutons de choix, pour zoomer et voir laquelle est la plus nette. Pincer ou toucher deux
 * fois zoome, un doigt déplace la photo agrandie, un simple tap cache ou montre les boutons.
 *
 * Une photo à la fois : les miniatures du bas changent de photo en gardant exactement le même
 * zoom au même endroit. En passant de l'une à l'autre, la plus floue saute aux yeux. Toutes les
 * photos sont chargées d'avance, pour que le passage soit instantané.
 *
 * Téléphone couché : la loupe prend tout l'écran (dans l'app installée, sans barre du tout).
 */
export function BurstLoupe({
  photos,
  start,
  picks,
  onClose,
}: {
  photos: PhotoCard[]
  /** La photo regardée dans le comparateur, celle qu'on agrandit. */
  start: number
  picks: BurstPicks
  /** Revenir au comparateur, sur la photo regardée en dernier. */
  onClose: (index: number) => void
}) {
  const [index, setIndex] = useState(Math.min(start, photos.length - 1))
  const [zoom, setZoom] = useState<CompareZoom>(NO_ZOOM)
  const [chrome, setChrome] = useState(true)
  const surface = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const photo = photos[index]
  const box = containBox(size, ratioOf(photo))

  // Toujours à jour pour les gestes, sans recréer les écouteurs.
  const state = useRef({ zoom, size, box, index })
  state.current = { zoom, size, box, index }

  // La taille de l'écran ; quand le téléphone tourne, le même détail reste au milieu.
  useEffect(() => {
    const element = surface.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      const next = sizeOf(element)
      const { size: before, zoom: current } = state.current
      setSize(next)
      if (before.width > 0 && before.height > 0)
        setZoom(keepCenter(current, before, next, ratioOf(photos[state.current.index])))
    })
    observer.observe(element)
    setSize(sizeOf(element))
    return () => observer.disconnect()
  }, [photos])

  /** Changer de photo : même zoom, même endroit (recadré si la photo n'a pas le même format). */
  const show = (next: number) => {
    if (next < 0 || next >= photos.length) return
    setIndex(next)
    setZoom((current) =>
      clampZoom(current, state.current.size, containBox(state.current.size, ratioOf(photos[next]))),
    )
  }

  // Sur ordinateur : ← et → changent de photo, Échap revient au comparateur.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') show(state.current.index - 1)
      else if (event.key === 'ArrowRight') show(state.current.index + 1)
      else if (event.key === 'Escape') {
        // Le comparateur, dessous, ne doit pas aussi revenir à la grille.
        event.stopImmediatePropagation()
        onClose(state.current.index)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // Sur ordinateur : la molette ou le pavé tactile zooment autour du pointeur.
  useEffect(() => {
    const element = surface.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const { zoom: current, size: area, box: photoBox } = state.current
      const point = pointIn(element, event)
      setZoom(zoomAt(current, point, current.scale * Math.exp(-event.deltaY / 300), area, photoBox))
    }
    // Un doigt posé tout près du bord : on empêche le geste « retour » de l'iPhone.
    const onTouch = (event: TouchEvent) => {
      const x = event.touches[0]?.clientX ?? SCREEN_EDGE_PX
      if (x < SCREEN_EDGE_PX || x > window.innerWidth - SCREEN_EDGE_PX) event.preventDefault()
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('touchstart', onTouch, { passive: false })
    return () => {
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('touchstart', onTouch)
    }
  }, [])

  // Les doigts posés, et le geste en cours : déplacer (un doigt), pincer (deux doigts, jusqu'à
  // ce que tous soient levés), ou double-tap. Un simple tap cache ou montre les boutons.
  const touches = useRef(new Map<number, Point>())
  const gesture = useRef<'pan' | 'pinch' | 'tap' | null>(null)
  const panFrom = useRef<{ point: Point; first: Point } | null>(null)
  const pinchStart = useRef<{ zoom: CompareZoom; middle: Point; distance: number } | null>(null)
  const lastTap = useRef<{ at: number; point: Point } | null>(null)
  const chromeTimer = useRef<number | null>(null)
  useEffect(() => () => clearTimer(chromeTimer), [])

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    const element = event.currentTarget
    try {
      // Le doigt reste attaché à la loupe même s'il passe sur un bouton.
      element.setPointerCapture(event.pointerId)
    } catch {
      // Doigt déjà levé : rien à retenir.
    }
    const point = pointIn(element, event)
    touches.current.set(event.pointerId, point)
    const { zoom: current, size: area, box: photoBox } = state.current
    if (touches.current.size === 1) {
      const previous = lastTap.current
      if (
        previous &&
        event.timeStamp - previous.at < DOUBLE_TAP_MS &&
        Math.hypot(point.x - previous.point.x, point.y - previous.point.y) < DOUBLE_TAP_PX
      ) {
        // Double-tap : zoom sur le point touché, ou retour à la photo entière.
        lastTap.current = null
        clearTimer(chromeTimer)
        gesture.current = 'tap'
        setZoom(toggleZoom(current, point, area, photoBox))
        return
      }
      lastTap.current = { at: event.timeStamp, point }
      gesture.current = 'pan'
      panFrom.current = { point, first: point }
      return
    }
    if (touches.current.size === 2) {
      gesture.current = 'pinch'
      lastTap.current = null
      clearTimer(chromeTimer)
      const [a, b] = [...touches.current.values()] as [Point, Point]
      pinchStart.current = { zoom: current, ...between(a, b) }
    }
  }

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!touches.current.has(event.pointerId)) return
    const point = pointIn(event.currentTarget, event)
    touches.current.set(event.pointerId, point)
    const { size: area, box: photoBox } = state.current
    if (gesture.current === 'pan' && panFrom.current && touches.current.size === 1) {
      const { point: last, first } = panFrom.current
      panFrom.current = { point, first }
      if (Math.hypot(point.x - first.x, point.y - first.y) > TAP_SLOP_PX) lastTap.current = null
      setZoom((current) => panZoom(current, point.x - last.x, point.y - last.y, area, photoBox))
    } else if (gesture.current === 'pinch' && pinchStart.current && touches.current.size >= 2) {
      const [a, b] = [...touches.current.values()] as [Point, Point]
      const { middle, distance } = between(a, b)
      setZoom(pinchZoom(pinchStart.current, middle, distance, area, photoBox))
    }
  }

  const onUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!touches.current.delete(event.pointerId)) return
    if (touches.current.size > 0) return
    // Un doigt posé puis levé sans bouger : un simple tap, s'il n'est pas suivi d'un second.
    if (gesture.current === 'pan' && lastTap.current) {
      clearTimer(chromeTimer)
      chromeTimer.current = window.setTimeout(() => setChrome((shown) => !shown), DOUBLE_TAP_MS)
    }
    gesture.current = null
    panFrom.current = null
    pinchStart.current = null
  }

  const zoomed = zoom.scale > 1.01
  const transform = `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`

  return (
    <div
      className={chrome ? 'burst-loupe' : 'burst-loupe bare'}
      role="dialog"
      aria-modal="true"
      aria-label="Loupe"
    >
      <div
        ref={surface}
        className="burst-loupe-surface"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {photos.map((each, position) => (
          <img
            key={each.id}
            src={each.displayUrl}
            alt={position === index ? `Photo ${position + 1}` : ''}
            draggable={false}
            className={position === index ? 'shown' : undefined}
            style={{ transform } as CSSProperties}
          />
        ))}
      </div>

      <header className="burst-loupe-bar">
        <button
          type="button"
          className="glass-round"
          aria-label="Revenir au comparateur"
          onClick={() => onClose(index)}
        >
          <ChevronLeftIcon />
        </button>
        <p className="burst-loupe-count">
          Photo {index + 1} / {photos.length}
          {zoomed && <span> · ×{zoom.scale.toFixed(1).replace('.', ',')}</span>}
        </p>
        {zoomed ? (
          <button type="button" className="burst-loupe-reset glass" onClick={() => setZoom(NO_ZOOM)}>
            Dézoomer
          </button>
        ) : (
          <span className="burst-loupe-side" />
        )}
      </header>

      <footer className="burst-loupe-foot">
        {photos.length > 1 && (
          <div className="burst-strip burst-loupe-strip">
            {photos.map((each, position) => (
              <button
                key={each.id}
                type="button"
                className={position === index ? 'compared focus' : undefined}
                aria-label={`Voir la photo ${position + 1}`}
                aria-pressed={position === index}
                onClick={() => show(position)}
              >
                <img src={each.thumbUrl} alt="" draggable={false} className={picks[each.id]} />
                <span className="burst-strip-number">{position + 1}</span>
              </button>
            ))}
          </div>
        )}
        <p className="burst-loupe-hint">
          {zoomed
            ? 'Touche une autre miniature : elle s’affiche au même endroit.'
            : 'Pince ou touche deux fois pour zoomer.'}
        </p>
      </footer>
    </div>
  )
}

/** Le même détail reste au milieu de l'écran quand sa taille change (le téléphone tourne). */
function keepCenter(zoom: CompareZoom, before: Size, after: Size, ratio: number): CompareZoom {
  const from = containBox(before, ratio)
  const to = containBox(after, ratio)
  const fx = ((before.width / 2 - zoom.x) / zoom.scale - from.x) / from.width
  const fy = ((before.height / 2 - zoom.y) / zoom.scale - from.y) / from.height
  const x = after.width / 2 - (to.x + fx * to.width) * zoom.scale
  const y = after.height / 2 - (to.y + fy * to.height) * zoom.scale
  return clampZoom({ scale: zoom.scale, x, y }, after, to)
}

function between(a: Point, b: Point): { middle: Point; distance: number } {
  return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) }
}

function pointIn(element: HTMLElement, event: { clientX: number; clientY: number }): Point {
  const box = element.getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}

function sizeOf(element: HTMLElement): Size {
  return { width: element.clientWidth, height: element.clientHeight }
}

function ratioOf(photo: { width: number; height: number } | undefined): number {
  return photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
}

function clearTimer(timer: { current: number | null }) {
  if (timer.current !== null) window.clearTimeout(timer.current)
  timer.current = null
}
