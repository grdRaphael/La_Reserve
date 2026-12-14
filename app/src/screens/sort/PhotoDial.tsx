import { hapticTrigger } from 'ios-haptics'
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type WheelEvent,
} from 'react'
import { ASPECT_TOOLS, type AspectTool } from '../../../shared/aspects'
import { releaseStop } from '../../lib/dial'
import { tick, wakeSound } from '../../lib/haptics'
import { CropIcon, EyeIcon, FocusIcon, MotionIcon, MountainIcon, SunIcon } from './Icons'

/** Écart entre deux crans de la règle, en pixels : large, pour régler au pouce sans viser. */
const STOP_PX = 128
/** Graduations entre deux crans : un petit clic à chacune. */
const MINOR = 8
/** Graduations dessinées au-delà des bouts, qui s'effacent. */
const OVERFLOW = 14
/** Au-delà de ce déplacement (px), le doigt fait glisser la règle au lieu de la toucher. */
const DRAG_START = 6
/** La vitesse du geste se mesure sur ses dernières millisecondes. */
const SPEED_WINDOW_MS = 90

export const TOOL_ICONS: Record<string, ReactNode> = {
  nettete: <FocusIcon size={20} />,
  cadrage: <CropIcon size={20} />,
  regard: <EyeIcon size={20} />,
  action: <MotionIcon size={20} />,
  lumiere: <SunIcon size={20} />,
  fond: <MountainIcon size={20} />,
}

/** Au-delà des bouts, la règle résiste (comme l'élastique d'iOS). */
function rubber(position: number, last: number): number {
  if (position < 0) return position * 0.3
  if (position > last) return last + (position - last) * 0.3
  return position
}

/**
 * La règle des réglages photo (retours du 07/12), dessinée comme celle de l'app Photos d'iOS :
 * de fines graduations qui défilent sous un repère fixe, le nom du réglage au-dessus, et à
 * droite le bouton de l'outil, cerclé de sa valeur. On la fait glisser du doigt, ou on touche
 * un de ses bords pour avancer d'un cran (ce toucher-là vibre aussi sur iPhone).
 * Le repère passe au jaune dès qu'un réglage s'écarte du premier cran, comme dans Photos.
 */
/** Ce que l'écran de tri peut demander à la bague. */
export type DialControl = { step: (direction: number) => void }

/** Défilement (px) qui fait un cran de bague : un coup de molette en donne une centaine. */
const WHEEL_STEP = 40

export function PhotoDial({
  tool,
  tools,
  index,
  sound,
  onChange,
  onNextTool,
  control,
}: {
  tool: AspectTool
  /** Les outils choisis dans les réglages, dans l'ordre du bouton. */
  tools: AspectTool[]
  /** Le cran enregistré pour la photo. */
  index: number
  sound: boolean
  onChange: (index: number) => void
  onNextTool: () => void
  /** Pour tourner la bague au clavier (touches [ et ], ticket n°31). */
  control?: RefObject<DialControl | null>
}) {
  const ruler = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const position = useRef(index)
  const drag = useRef<{
    x: number
    start: number
    moved: boolean
    tooth: number
    samples: { t: number; p: number }[]
  } | null>(null)
  const [shown, setShown] = useState(index)
  const latest = useRef({ index, onChange, sound })
  latest.current = { index, onChange, sound }
  const last = tool.stops.length - 1

  // Le bouton d'outil vibre sous le doigt sur iPhone (bibliothèque ios-haptics).
  const switchable = tools.length > 1
  useEffect(() => {
    if (switchable) hapticTrigger(button.current ?? undefined)
  }, [switchable])

  const place = (value: number, animate: boolean) => {
    position.current = value
    const element = band.current
    if (!element) return
    element.style.transition = animate ? 'transform 280ms cubic-bezier(0.2, 0.9, 0.3, 1.15)' : 'none'
    element.style.transform = `translateX(${-value * STOP_PX}px)`
  }

  // Nouvelle photo, nouvel outil ou annulation : la règle revient sans animation sur son cran.
  // biome-ignore lint/correctness/useExhaustiveDependencies: l'outil change le nombre de crans.
  useLayoutEffect(() => {
    place(index, false)
    setShown(index)
  }, [index, tool.id])

  const settle = (target: number) => {
    const stop = Math.min(last, Math.max(0, target))
    place(stop, true)
    setShown(stop)
    if (stop !== latest.current.index) latest.current.onChange(stop)
  }

  const step = (direction: number) => {
    const target = Math.min(last, Math.max(0, Math.round(position.current) + direction))
    if (target !== Math.round(position.current)) tick({ strong: true, sound: latest.current.sound })
    settle(target)
  }

  useImperativeHandle(control, () => ({ step }))

  // La molette de la souris tourne la bague (ticket n°31) : un cran par coup de molette, quel
  // que soit le sens où on la roule ; un pavé tactile envoie beaucoup de petits pas, cumulés.
  const wheel = useRef({ sum: 0, at: 0 })
  const roll = (event: WheelEvent<HTMLDivElement>) => {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    const now = event.timeStamp
    if (now - wheel.current.at > 250) wheel.current.sum = 0
    wheel.current.at = now
    wheel.current.sum += delta
    if (Math.abs(wheel.current.sum) < WHEEL_STEP) return
    step(wheel.current.sum > 0 ? 1 : -1)
    wheel.current.sum = 0
  }

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    wakeSound()
    drag.current = {
      x: event.clientX,
      start: position.current,
      moved: false,
      tooth: Math.round(position.current * MINOR),
      samples: [{ t: event.timeStamp, p: position.current }],
    }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current) return
    const dx = event.clientX - current.x
    if (!current.moved) {
      if (Math.abs(dx) < DRAG_START) return
      current.moved = true
      // Capturé seulement pour un vrai glissement : un simple toucher reste un clic (qui vibre).
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const value = rubber(current.start - dx / STOP_PX, last)
    place(value, false)
    current.samples = [...current.samples.slice(-7), { t: event.timeStamp, p: value }]
    const tooth = Math.round(value * MINOR)
    if (tooth !== current.tooth) {
      current.tooth = tooth
      const onStop = tooth % MINOR === 0 && tooth >= 0 && tooth <= last * MINOR
      tick({ strong: onStop, sound: latest.current.sound })
    }
    const stop = Math.min(last, Math.max(0, Math.round(value)))
    setShown(stop)
  }

  const up = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    drag.current = null
    if (!current) return
    if (!current.moved) {
      // Un toucher sur un bord : un cran de ce côté.
      const rect = event.currentTarget.getBoundingClientRect()
      step(event.clientX < rect.left + rect.width / 2 ? -1 : 1)
      return
    }
    const end = current.samples[current.samples.length - 1]
    const first = current.samples.find((sample) => end && end.t - sample.t <= SPEED_WINDOW_MS)
    const seconds = first && end ? (end.t - first.t) / 1000 : 0
    const speed = first && end && seconds > 0 ? (end.p - first.p) / seconds : 0
    settle(releaseStop({ start: current.start, position: position.current, speed, last }))
  }

  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!direction) return
    event.preventDefault()
    step(direction)
  }

  const teeth: ReactNode[] = []
  for (let tooth = -OVERFLOW; tooth <= last * MINOR + OVERFLOW; tooth++) {
    const inside = tooth >= 0 && tooth <= last * MINOR
    const major = inside && tooth % MINOR === 0
    teeth.push(
      <span
        key={tooth}
        className={major ? 'dial-tooth major' : inside ? 'dial-tooth' : 'dial-tooth outside'}
        style={{ left: (tooth * STOP_PX) / MINOR }}
      />,
    )
  }

  const current = tool.stops[shown] ?? tool.stops[0]
  const adjusted = shown !== 0
  const toolPosition = tools.findIndex((item) => item.id === tool.id)
  const progress = last > 0 ? shown / last : 0
  return (
    <div className={adjusted ? 'dial adjusted' : 'dial'}>
      <p className="dial-head" aria-hidden="true">
        <span className="dial-tool-name">{tool.label}</span>
        <span key={`${tool.id}-${shown}`} className="dial-value">
          {current?.mark && <small>{current.mark} mm</small>}
          {current?.label}
        </span>
      </p>
      <div
        ref={ruler}
        className="dial-ruler"
        role="slider"
        tabIndex={0}
        aria-label={tool.label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={shown}
        aria-valuetext={current?.label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(event) => {
          // Safari n'autorise le son qu'après un vrai toucher : le lever du doigt en est un.
          wakeSound()
          up(event)
        }}
        onPointerCancel={up}
        onKeyDown={key}
        onWheel={roll}
      >
        <div ref={band} className="dial-band">
          {teeth}
        </div>
        <span key={`needle-${shown}`} className="dial-needle" />
      </div>
      {switchable && (
        <button
          ref={button}
          type="button"
          className="dial-tool glass-round"
          aria-label={`Réglage suivant (${tool.label}, ${toolPosition + 1} sur ${tools.length})`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onNextTool}
        >
          <svg className="dial-tool-ring" viewBox="0 0 48 48" aria-hidden="true">
            <circle
              cx="24"
              cy="24"
              r="21"
              pathLength="100"
              strokeDasharray={`${progress * 100} 100`}
              opacity={progress > 0 ? 1 : 0}
            />
          </svg>
          {TOOL_ICONS[tool.id]}
        </button>
      )}
    </div>
  )
}

/** Ce que la règle a réglé, en petites pastilles sur la photo (rien pour une photo nette). */
export function AspectChips({
  sharpness,
  aspects,
  burst,
}: {
  sharpness: number | null
  aspects: Record<string, string> | undefined
  /** Photo gardée dans le comparateur de rafale : « ⭐ La meilleure », « Gardée · 2 sur 3 ». */
  burst?: { label: string; best: boolean }
}) {
  const chips: { key: string; label: string; tone: string }[] = []
  if (burst) chips.push({ key: 'rafale', label: burst.label, tone: burst.best ? 'burst best' : 'burst' })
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
