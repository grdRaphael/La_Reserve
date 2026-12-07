import { hapticTrigger } from 'ios-haptics'
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ASPECT_TOOLS, type AspectTool } from '../../../shared/aspects'
import { tick } from '../../lib/haptics'
import { Emoji } from '../../ui/Emoji'
import { CameraIcon } from './Icons'

/** Flou maximal de la photo quand la bague de mise au point est tout au bout, en pixels. */
const MAX_BLUR = 9
/** Temps sans mouvement après lequel la bague est considérée comme arrêtée. */
const SETTLE_MS = 140
/** Écart entre deux dents de la bague (le motif des stries), en pixels : un « clic » par dent. */
const TOOTH_PX = 10

/**
 * La bague (tickets n°61 et n°62, retours du 07/12) : on la fait glisser du doigt, comme la
 * bague dentée d'un objectif, et elle s'arrête sur un cran. À gauche, le bouton appareil photo
 * change d'outil : mise au point, cadrage (bague de zoom), regard, action, lumière, fond.
 * Chaque dent qui passe donne un petit clic quand le téléphone le permet.
 *
 * Défilement natif avec crans (CSS scroll-snap) : l'élan et l'arrêt viennent du téléphone.
 */
export function AspectRing({
  tool,
  index,
  onChange,
  onNextTool,
  onTurn,
}: {
  tool: AspectTool
  /** Le cran enregistré pour la photo. */
  index: number
  onChange: (index: number) => void
  /** Le bouton appareil photo : l'outil suivant. */
  onNextTool: () => void
  /** Mise au point seulement : le flou à donner à la photo pendant qu'on tourne (0 au repos). */
  onTurn?: (blur: number) => void
}) {
  const ring = useRef<HTMLDivElement>(null)
  const camera = useRef<HTMLButtonElement>(null)
  const settle = useRef<number | undefined>(undefined)
  const mouse = useRef<{ x: number; left: number } | null>(null)
  /** Le saut sans animation d'une nouvelle photo ou d'un nouvel outil : pas un geste. */
  const jumping = useRef(false)
  const lastTooth = useRef(0)
  const [shown, setShown] = useState(index)
  const latest = useRef({ index, onChange, onTurn })
  latest.current = { index, onChange, onTurn }
  const last = tool.stops.length - 1

  // Le bouton appareil photo vibre sous le doigt sur iPhone (le vrai toucher compte).
  useEffect(() => hapticTrigger(camera.current ?? undefined), [])
  useEffect(() => () => window.clearTimeout(settle.current), [])

  // Nouvelle photo, nouvel outil ou annulation : la bague revient sans animation sur son cran.
  // biome-ignore lint/correctness/useExhaustiveDependencies: l'outil change le nombre de crans.
  useLayoutEffect(() => {
    const element = ring.current
    if (element) {
      const left = last > 0 ? ((element.scrollWidth - element.clientWidth) * index) / last : 0
      jumping.current = Math.abs(element.scrollLeft - left) > 1
      element.scrollLeft = left
      lastTooth.current = Math.floor(left / TOOTH_PX)
    }
    setShown(index)
  }, [index, tool.id, last])

  const span = () => {
    const element = ring.current
    return element ? element.scrollWidth - element.clientWidth : 0
  }

  const goTo = (stop: number) => {
    ring.current?.scrollTo({ left: last > 0 ? (span() * stop) / last : 0, behavior: 'smooth' })
  }

  const onScroll = () => {
    const element = ring.current
    const total = span()
    if (!element || total === 0) return
    if (jumping.current) {
      jumping.current = false
      return
    }
    const tooth = Math.floor(element.scrollLeft / TOOTH_PX)
    if (tooth !== lastTooth.current) {
      lastTooth.current = tooth
      tick()
    }
    const fraction = Math.min(1, Math.max(0, element.scrollLeft / total))
    const stop = Math.round(fraction * last)
    setShown(stop)
    latest.current.onTurn?.(fraction * MAX_BLUR)
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      if (mouse.current) return
      latest.current.onTurn?.(0)
      if (stop !== latest.current.index) latest.current.onChange(stop)
    }, SETTLE_MS)
  }

  // À la souris (ordinateur) : on attrape la bague et on la fait tourner.
  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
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
    goTo(shown)
  }

  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    goTo(Math.min(last, Math.max(0, shown + step)))
  }

  const position = ASPECT_TOOLS.findIndex((item) => item.id === tool.id)
  const current = tool.stops[shown] ?? tool.stops[0]
  return (
    <div className="aspect-bar">
      <button
        ref={camera}
        type="button"
        className="aspect-camera glass-round"
        aria-label={`Changer d'outil (${tool.label}, ${position + 1} sur ${ASPECT_TOOLS.length})`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onNextTool}
      >
        <CameraIcon />
      </button>
      <div className={`aspect-ring skin-${tool.skin}`}>
        <p className="aspect-ring-title" aria-hidden="true">
          <Emoji char={tool.emoji} /> {tool.label}
          <span className="aspect-ring-dots">
            {ASPECT_TOOLS.map((item) => (
              <span key={item.id} className={item.id === tool.id ? 'on' : undefined} />
            ))}
          </span>
        </p>
        <span className="aspect-ring-index" aria-hidden="true" />
        <div
          ref={ring}
          className="aspect-ring-track"
          role="slider"
          tabIndex={0}
          aria-label={tool.label}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={shown}
          aria-valuetext={current?.label}
          onScroll={onScroll}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={key}
        >
          {/* La bague fait deux largeurs : on voit le cran choisi sous le repère, ses voisins sur les côtés. */}
          <div
            className="aspect-ring-band"
            style={{ width: `${100 + last * 50}%`, '--n': last + 2 } as CSSProperties}
          >
            <span className="aspect-ring-pad" />
            {tool.stops.map((stop, stopIndex) => (
              <span
                key={stop.label}
                className={stopIndex === shown ? 'aspect-ring-stop current' : 'aspect-ring-stop'}
              >
                {stop.mark && <small>{stop.mark}</small>}
                {stop.label}
              </span>
            ))}
            <span className="aspect-ring-pad" />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Ce que la bague a réglé, en petites pastilles sur la photo (rien pour une photo nette). */
export function AspectChips({
  sharpness,
  aspects,
}: {
  sharpness: number | null
  aspects: Record<string, string> | undefined
}) {
  const chips: { key: string; label: string; tone: string }[] = []
  if (sharpness === 2) chips.push({ key: 'nettete', label: 'Flou joli', tone: 'pretty' })
  if (sharpness === 1) chips.push({ key: 'nettete', label: 'Flou raté', tone: 'missed' })
  for (const item of ASPECT_TOOLS) {
    const tagId = aspects?.[item.id]
    const stop = tagId ? item.stops.find((candidate) => candidate.tagId === tagId) : undefined
    if (stop) chips.push({ key: item.id, label: stop.label, tone: 'aspect' })
  }
  if (chips.length === 0) return null
  return (
    <span className="aspect-chips">
      {chips.map((chip) => (
        <span key={`${chip.key}-${chip.label}`} className={`aspect-chip ${chip.tone}`}>
          {chip.label}
        </span>
      ))}
    </span>
  )
}
