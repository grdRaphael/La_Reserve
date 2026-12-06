import { lazy, type PointerEvent as ReactPointerEvent, Suspense, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { type FanSide, type WheelItem, wheelEmoji, wheelLabel } from '../../lib/wheel'
import { Emoji } from '../../ui/Emoji'

/** L'Option Wheel de React Bits : chargée seulement si ce style est choisi. */
const OptionWheel = lazy(() => import('../../vendor/react-bits/OptionWheel'))

const LONG_PRESS_MS = 480
const MOVE_TOLERANCE = 10

/**
 * La « molette » (retour du 06/12, Option Wheel de React Bits) : les cases en liste courbe
 * du côté du pouce, qu'on fait tourner en glissant ; celle du milieu est mise en avant, les
 * autres s'éloignent en fondu. Toucher une case la choisit, appui long = ses options,
 * toucher à côté ferme.
 */
export function OptionArc({
  items,
  side,
  level,
  caption,
  appliedIds,
  onPick,
  onLongPress,
  onClose,
}: {
  items: WheelItem[]
  side: FanSide
  /** Change à chaque niveau : la molette repart du milieu. */
  level: string
  caption: string
  appliedIds?: Set<string>
  /** Index dans `items`. */
  onPick: (index: number) => void
  onLongPress?: (index: number) => void
  onClose: () => void
}) {
  // « Fermer » est inutile : toucher à côté ferme.
  const shown = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind !== 'close')
  const onRight = side === 'left'
  const press = useRef<{
    x: number
    y: number
    slot: number | null
    timer: ReturnType<typeof setTimeout> | null
  }>(null)
  const longPressed = useRef(false)
  const moved = useRef(false)

  const clearTimer = () => {
    if (press.current?.timer) clearTimeout(press.current.timer)
  }
  useEffect(
    () => () => {
      if (press.current?.timer) clearTimeout(press.current.timer)
    },
    [],
  )

  const slotAt = (target: EventTarget | null) => {
    const row = (target as HTMLElement | null)?.closest?.('[data-slot]')
    return row ? Number(row.getAttribute('data-slot')) : null
  }

  const handlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      event.stopPropagation()
      const slot = slotAt(event.target)
      longPressed.current = false
      moved.current = false
      press.current = { x: event.clientX, y: event.clientY, slot, timer: null }
      if (slot !== null && onLongPress) {
        press.current.timer = setTimeout(() => {
          longPressed.current = true
          onLongPress(shown[slot].index)
        }, LONG_PRESS_MS)
      }
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!press.current) return
      if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > MOVE_TOLERANCE) {
        moved.current = true
        clearTimer()
      }
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      event.stopPropagation()
      const started = press.current
      clearTimer()
      press.current = null
      // Toucher à côté de la liste (sans glisser) : on ferme.
      if (started && started.slot === null && !moved.current && !longPressed.current) {
        const inList = (event.target as HTMLElement).closest('.option-wheel')
        if (!inList) onClose()
      }
    },
    onPointerCancel: () => {
      clearTimer()
      press.current = null
    },
  }

  return createPortal(
    <div
      className={`option-layer ${onRight ? 'right' : 'left'}`}
      role="dialog"
      aria-label="Choisir un sujet"
      {...handlers}
    >
      {caption && <p className="arc-caption">{caption}</p>}
      <div className="option-column">
        <Suspense fallback={null}>
          <OptionWheel
            key={level}
            items={shown.map(({ item }) => wheelLabel(item))}
            defaultSelected={Math.floor((shown.length - 1) / 2)}
            side={onRight ? 'right' : 'left'}
            fontSize={1.35}
            spacing={2.6}
            tilt={9}
            blur={0.5}
            fade={0.12}
            minOpacity={0.3}
            inset={18}
            textColor="rgba(255, 255, 255, 0.7)"
            activeColor="#ffffff"
            renderItem={(label, slot) => {
              const item = shown[slot]?.item
              const applied = item?.kind === 'quick' && (appliedIds?.has(item.tag.id) ?? false)
              return (
                <span className="option-row" data-slot={slot}>
                  {item && <Emoji char={wheelEmoji(item)} className="option-emoji" />}
                  <span className="option-name">{label}</span>
                  {applied && (
                    <span className="option-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </span>
              )
            }}
            onPick={(slot) => {
              if (longPressed.current) return
              const entry = shown[slot]
              if (entry) onPick(entry.index)
            }}
          />
        </Suspense>
      </div>
    </div>,
    document.body,
  )
}
