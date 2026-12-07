import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FOCUS_STOPS, stopOf } from '../../lib/focusRing'

/**
 * La bague de mise au point (ticket n°61, demande du 07/12) : c'est elle qui juge si la photo
 * est floue, et un flou peut être beau. Trois crans, comme la bague dentée d'un objectif :
 * Net, Flou joli, Flou raté (netteté 3, 2 et 1). En tournant, la photo se floute pour de vrai ;
 * au lâcher, elle redevient nette et garde un badge. La bague ne décide rien d'autre :
 * garder ou écarter reste un geste à part.
 *
 * Défilement natif avec crans (CSS scroll-snap) : l'élan et l'arrêt sur un cran viennent du
 * téléphone. Aucune bibliothèque web ne fait mieux (les règles du genre sont pour iOS natif).
 */
/** Flou maximal de la photo quand la bague est tout au bout, en pixels. */
const MAX_BLUR = 9
/** Temps sans mouvement après lequel la bague est considérée comme arrêtée. */
const SETTLE_MS = 140

export function FocusRing({
  sharpness,
  onChange,
  onTurn,
}: {
  /** Netteté de la photo (null : pas encore jugée, donc nette). */
  sharpness: number | null
  onChange: (sharpness: number) => void
  /** Pendant qu'on tourne : le flou à donner à la photo, en pixels (0 au repos). */
  onTurn: (blur: number) => void
}) {
  const ring = useRef<HTMLDivElement>(null)
  const settle = useRef<number | undefined>(undefined)
  const mouse = useRef<{ x: number; left: number } | null>(null)
  /** Le saut sans animation d'une nouvelle photo : ce n'est pas elle qui tourne la bague. */
  const jumping = useRef(false)
  const value = stopOf(sharpness)
  const [shown, setShown] = useState(value)
  const latest = useRef({ value, onChange, onTurn })
  latest.current = { value, onChange, onTurn }

  const span = () => {
    const element = ring.current
    return element ? element.scrollWidth - element.clientWidth : 0
  }

  const goTo = (index: number, smooth: boolean) => {
    const element = ring.current
    if (!element) return
    if (!smooth) jumping.current = element.scrollLeft !== (span() * index) / (FOCUS_STOPS.length - 1)
    element.scrollTo({
      left: (span() * index) / (FOCUS_STOPS.length - 1),
      behavior: smooth ? 'smooth' : 'auto',
    })
  }

  // Nouvelle photo (ou annulation) : la bague revient sans animation sur le cran enregistré.
  useLayoutEffect(() => {
    const element = ring.current
    if (element) {
      const left = ((element.scrollWidth - element.clientWidth) * value) / (FOCUS_STOPS.length - 1)
      jumping.current = element.scrollLeft !== left
      element.scrollLeft = left
    }
    setShown(value)
  }, [value])

  useEffect(() => () => window.clearTimeout(settle.current), [])

  const onScroll = () => {
    const element = ring.current
    const total = span()
    if (!element || total === 0) return
    if (jumping.current) {
      jumping.current = false
      return
    }
    const fraction = Math.min(1, Math.max(0, element.scrollLeft / total))
    const index = Math.round(fraction * (FOCUS_STOPS.length - 1))
    setShown(index)
    latest.current.onTurn(fraction * MAX_BLUR)
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      if (mouse.current) return
      latest.current.onTurn(0)
      const stop = FOCUS_STOPS[index]
      if (stop && index !== latest.current.value) latest.current.onChange(stop.sharpness)
    }, SETTLE_MS)
  }

  // À la souris (ordinateur) : on attrape la bague et on la fait tourner.
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || !ring.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    mouse.current = { x: event.clientX, left: ring.current.scrollLeft }
    ring.current.style.scrollSnapType = 'none'
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!mouse.current || !ring.current) return
    ring.current.scrollLeft = mouse.current.left - (event.clientX - mouse.current.x)
  }
  const up = () => {
    if (!mouse.current || !ring.current) return
    mouse.current = null
    ring.current.style.scrollSnapType = ''
    goTo(shown, true)
  }

  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    goTo(Math.min(FOCUS_STOPS.length - 1, Math.max(0, shown + step)), true)
  }

  const current = FOCUS_STOPS[shown] ?? FOCUS_STOPS[0]
  return (
    <div className="focus-ring">
      <span className="focus-ring-index" aria-hidden="true" />
      <div
        ref={ring}
        className="focus-ring-track"
        role="slider"
        tabIndex={0}
        aria-label="Bague de mise au point"
        aria-valuemin={0}
        aria-valuemax={FOCUS_STOPS.length - 1}
        aria-valuenow={shown}
        aria-valuetext={current.label}
        onScroll={onScroll}
        onPointerDown={(event) => {
          // La bague ne fait jamais glisser la photo.
          event.stopPropagation()
          down(event)
        }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        {/* Comme sur un objectif : la bague striée, et ses crans gravés qui défilent sous le repère. */}
        <div className="focus-ring-teeth">
          <span className="focus-ring-pad" />
          {FOCUS_STOPS.map((stop, index) => (
            <span
              key={stop.sharpness}
              className={index === shown ? 'focus-ring-stop current' : 'focus-ring-stop'}
            >
              {stop.label}
            </span>
          ))}
          <span className="focus-ring-pad" />
        </div>
      </div>
    </div>
  )
}

/** Le badge laissé sur la photo par la bague (rien pour une photo nette). */
export function BlurBadge({ sharpness }: { sharpness: number | null }) {
  const stop = FOCUS_STOPS[stopOf(sharpness)]
  if (!stop || stop.sharpness === 3) return null
  return (
    <span key={stop.sharpness} className={stop.sharpness === 2 ? 'blur-badge pretty' : 'blur-badge missed'}>
      {stop.label}
    </span>
  )
}
