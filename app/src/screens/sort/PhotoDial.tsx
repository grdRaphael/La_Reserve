import { hapticTrigger } from 'ios-haptics'
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ASPECT_TOOLS, type AspectTool } from '../../../shared/aspects'
import { releaseStop } from '../../lib/dial'
import { tick, wakeSound } from '../../lib/haptics'
import { CropIcon, EyeIcon, FocusIcon, MotionIcon, MountainIcon, SunIcon } from './Icons'

/** Écart entre deux crans de la règle, en pixels : large, pour régler au pouce sans viser. */
const STOP_PX = 112
/** Graduations entre deux crans : un petit clic à chacune. */
const MINOR = 8
/** Graduations dessinées au-delà des bouts, qui s'effacent. */
const OVERFLOW = 14
/** Au-delà de ce déplacement (px), le doigt fait glisser la règle au lieu de la toucher. */
const DRAG_START = 6
/** Flou maximal de la photo quand la mise au point est tout au bout, en pixels. */
const MAX_BLUR = 9
/** La vitesse du geste se mesure sur ses dernières millisecondes. */
const SPEED_WINDOW_MS = 90

const ICONS: Record<string, ReactNode> = {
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
export function PhotoDial({
  tool,
  tools,
  index,
  sound,
  onChange,
  onNextTool,
  onTurn,
}: {
  tool: AspectTool
  /** Les outils choisis dans les réglages, dans l'ordre du bouton. */
  tools: AspectTool[]
  /** Le cran enregistré pour la photo. */
  index: number
  sound: boolean
  onChange: (index: number) => void
  onNextTool: () => void
  /** Mise au point seulement : le flou à donner à la photo pendant qu'on tourne (0 au repos). */
  onTurn?: (blur: number) => void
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
  const latest = useRef({ index, onChange, onTurn, sound })
  latest.current = { index, onChange, onTurn, sound }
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
    latest.current.onTurn?.(0)
    if (stop !== latest.current.index) latest.current.onChange(stop)
  }

  const step = (direction: number) => {
    const target = Math.min(last, Math.max(0, Math.round(position.current) + direction))
    if (target !== Math.round(position.current)) tick({ strong: true, sound: latest.current.sound })
    settle(target)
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
    if (last > 0) latest.current.onTurn?.(Math.min(1, Math.max(0, value / last)) * MAX_BLUR)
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
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        <div ref={band} className="dial-band">
          {teeth}
        </div>
        {/*
          Dernier essai pour la vibration sur iPhone (iOS 26.5 a fermé l'astuce du clic par
          programme) : le vrai interrupteur d'iOS, invisible, directement sous le doigt.
        */}
        <input type="checkbox" className="dial-haptic" tabIndex={-1} aria-hidden="true" {...{ switch: '' }} />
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
          {ICONS[tool.id]}
        </button>
      )}
    </div>
  )
}

/** Ce que la règle a réglé, en petites pastilles sur la photo (rien pour une photo nette). */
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
