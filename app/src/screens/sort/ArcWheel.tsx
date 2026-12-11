import {
  type CSSProperties,
  lazy,
  type PointerEvent as ReactPointerEvent,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { arcLayout, magnify, nearestArcItem } from '../../lib/arcLayout'
import { useBallStyle } from '../../lib/useBallStyle'
import { useBubbleSize } from '../../lib/useBubbleSize'
import {
  type FanSide,
  isFolderItem,
  type Offset,
  type WheelItem,
  wheelColor,
  wheelEmoji,
  wheelLabel,
} from '../../lib/wheel'
import { Emoji } from '../../ui/Emoji'
import { FolderDeco } from './FolderDeco'
import { WheelTitle } from './WheelTitle'

/** Les Glass Icons de React Bits (WebGL) : chargées seulement si ce style est choisi. */
const GlassIcons = lazy(() => import('../../vendor/react-bits/GlassIcons'))

/** Dégradé de la plaque : la couleur de la case, éclaircie en haut à gauche. */
export function plateGradient(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1]
  if (!hex) return color
  const light = [0, 2, 4]
    .map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16)
      return Math.round(channel + (255 - channel) * 0.35)
        .toString(16)
        .padStart(2, '0')
    })
    .join('')
  return `linear-gradient(135deg, #${light}, ${color})`
}

/** Durée d'un appui long sur une case (ms), comme l'éventail. */
const LONG_PRESS_MS = 480
/** Au-delà, le doigt glisse : ce n'est plus un appui long. */
const MOVE_TOLERANCE = 10

function useScreen() {
  const [screen, setScreen] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  useEffect(() => {
    const update = () => setScreen({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return screen
}

/**
 * Le « grand arc » (retour du 06/12) : de grandes bulles sur un arc qui prend presque
 * toute la hauteur de l'écran, collé au bord du côté du pouce, avec les noms écrits à plat
 * à côté. La bulle sous le doigt grossit (comme le Dock du Mac) ; on peut toucher une
 * bulle, ou poser le doigt et glisser le long de l'arc puis relâcher sur la bonne.
 * Toucher à côté ferme ; appui long = modifier la roue (WheelEdit).
 */
export function ArcWheel({
  items,
  side,
  level,
  trail,
  appliedIds,
  onPick,
  onLongPress,
  onClose,
  skin = 'marble',
  handedOff = false,
}: {
  /** La roue se modifie par-dessus (WheelEdit) : celle-ci ne garde que le doigt posé. */
  handedOff?: boolean
  /** Billes brillantes, ou tuiles de verre sur une plaque de couleur (retour du 06/12). */
  skin?: 'marble' | 'glass'
  items: WheelItem[]
  side: FanSide
  /** Change à chaque niveau : l'arc rejoue son apparition. */
  level: string
  /** Le chemin jusqu'à ce niveau : le dernier nom devient le titre de la roue. */
  trail: string[]
  appliedIds?: Set<string>
  /** Index dans `items`. */
  onPick: (index: number) => void
  onLongPress?: (index: number) => void
  onClose: () => void
}) {
  const screen = useScreen()
  const ball = useBallStyle()
  // « Fermer » est inutile : toucher à côté ferme.
  const shown = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind !== 'close')
  const layout = arcLayout(shown.length, side, screen, useBubbleSize().arc)
  const onRight = side === 'left'

  const [finger, setFinger] = useState<Offset | null>(null)
  const press = useRef<{
    start: Offset
    target: number | null
    timer: ReturnType<typeof setTimeout> | null
  } | null>(null)
  const longPressed = useRef(false)
  /** Les noms affichés : on vise d'après leur vraie largeur. */
  const labels = useRef<(HTMLSpanElement | null)[]>([])
  const labelWidths = () => labels.current.slice(0, shown.length).map((label) => label?.offsetWidth ?? 0)
  const aimAt = (point: Offset) => nearestArcItem(layout, side, point, labelWidths())
  const clearTimer = () => {
    if (press.current?.timer) clearTimeout(press.current.timer)
    if (press.current) press.current.timer = null
  }
  // Roue fermée pendant un appui : l'appui long ne se déclenche plus.
  useEffect(
    () => () => {
      if (press.current?.timer) clearTimeout(press.current.timer)
    },
    [],
  )

  const pointOf = (event: ReactPointerEvent) => ({ x: event.clientX, y: event.clientY })
  // Au clavier (ticket n°31), la case qui a le focus grossit comme sous le doigt.
  const [keyed, setKeyed] = useState<number | null>(null)
  const aimed = finger ? aimAt(finger) : keyed

  const handlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      event.stopPropagation()
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Doigt déjà levé : rien à suivre.
      }
      const point = pointOf(event)
      const target = aimAt(point)
      longPressed.current = false
      press.current = { start: point, target, timer: null }
      setFinger(point)
      if (target !== null && onLongPress) {
        press.current.timer = setTimeout(() => {
          longPressed.current = true
          onLongPress(shown[target].index)
        }, LONG_PRESS_MS)
      }
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!press.current) return
      const point = pointOf(event)
      const { start } = press.current
      if (Math.hypot(point.x - start.x, point.y - start.y) > MOVE_TOLERANCE) clearTimer()
      setFinger(point)
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      event.stopPropagation()
      const started = press.current
      clearTimer()
      press.current = null
      setFinger(null)
      if (!started || longPressed.current) return
      const target = aimAt(pointOf(event))
      if (target !== null) onPick(shown[target].index)
      else if (started.target === null) onClose()
    },
    onPointerCancel: () => {
      clearTimer()
      press.current = null
      setFinger(null)
    },
  }

  return createPortal(
    <>
      <div className={`wheel-veil ${onRight ? 'right' : 'left'}`} aria-hidden="true" />
      <div
        className={`arc-layer ${onRight ? 'right' : 'left'}${skin === 'glass' ? ' glass-tiles' : ''}${handedOff ? ' handed-off' : ''}`}
        role="dialog"
        aria-label={trail.length > 0 ? `Choisir un tag : ${trail.join(' › ')}` : 'Choisir un tag'}
        {...handlers}
      >
        <div key={level} className="arc-level">
          {/* Dans le croissant libre entre les bulles et le bord de l'écran. */}
          <WheelTitle
            names={trail}
            center={layout.circle.center}
            radius={layout.circle.radius - layout.size / 2 - (skin === 'glass' ? 58 : 46)}
            angle={onRight ? Math.PI : 0}
            fontSize={30}
            rim
          />
          {skin === 'glass' && (
            <Suspense fallback={null}>
              <GlassIcons
                className="arc-glass-icons"
                size={layout.size}
                labels="none"
                plate="tilt"
                tilt={24}
                hover="lift"
                active={aimed}
                items={shown.map(({ item }, slot) => ({
                  id: slot,
                  icon: <Emoji char={wheelEmoji(item)} />,
                  color: plateGradient(wheelColor(item)),
                  style: {
                    left: layout.centers[slot].x - layout.size / 2,
                    top: layout.centers[slot].y - layout.size / 2,
                  },
                }))}
              />
            </Suspense>
          )}
          {shown.map(({ item }, slot) => {
            const center = layout.centers[slot]
            const scale = finger
              ? magnify(Math.abs(center.y - finger.y), layout.size)
              : slot === keyed
                ? 1.28
                : 1
            const applied = item.kind === 'quick' && (appliedIds?.has(item.tag.id) ?? false)
            const key = `${item.kind}-${item.kind === 'subject' ? item.subject.id : 'id' in item ? item.id : slot}`
            const style = {
              left: center.x,
              top: center.y,
              '--size': `${layout.size}px`,
              '--s': scale,
              '--i': slot,
              '--item-color': wheelColor(item),
              zIndex: Math.round(scale * 10),
            } as CSSProperties
            return (
              <div key={key} className={slot === aimed ? 'arc-item active' : 'arc-item'} style={style}>
                {isFolderItem(item) && (
                  <FolderDeco part="back" peek={item.peek} style={skin === 'glass' ? 'moons' : undefined} />
                )}
                <span className={`arc-bubble ball ball-${ball}`}>
                  {skin !== 'glass' && <Emoji char={wheelEmoji(item)} className="arc-emoji" />}
                  {applied && (
                    <span className="fan-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </span>
                {isFolderItem(item) && (
                  <FolderDeco part="front" peek={item.peek} style={skin === 'glass' ? 'moons' : undefined} />
                )}
                <span
                  className="arc-label"
                  ref={(element) => {
                    labels.current[slot] = element
                  }}
                >
                  {wheelLabel(item)}
                </span>
              </div>
            )
          })}
        </div>
        {/* Pour les lecteurs d'écran et le clavier : les mêmes cases, en boutons. */}
        <ul className="sr-only">
          {shown.map(({ item, index }, slot) => (
            <li key={`a11y-${index}`}>
              <button
                type="button"
                onClick={() => onPick(index)}
                onFocus={() => setKeyed(slot)}
                onBlur={() => setKeyed(null)}
              >
                {wheelLabel(item)}
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={onClose}>
              Fermer la roue
            </button>
          </li>
        </ul>
      </div>
    </>,
    document.body,
  )
}
