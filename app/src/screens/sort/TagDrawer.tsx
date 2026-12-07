import { type CSSProperties, memo, type PointerEvent, type Ref, useRef } from 'react'
import { useBallStyle } from '../../lib/useBallStyle'
import type { Offset } from '../../lib/wheel'
import { Emoji } from '../../ui/Emoji'
import type { Chip } from '../wheel/AddSheet'
import { FolderDeco } from './FolderDeco'

/** Au-delà de ce déplacement vers le haut (px), le tag quitte le tiroir. */
const LIFT_START = 10

/**
 * Le tiroir des tags (retour du 07/12, à l'essai), en bas quand on modifie la roue : il défile
 * de gauche à droite ; un tag tiré vers le haut se pose où on veut sur la roue, touché il
 * s'ajoute à la fin. Une bulle de la roue glissée dans le tiroir est enlevée.
 */
export function TagDrawer({
  ref,
  chips,
  lifted,
  removing,
  onTap,
  onLift,
  onDrop,
  onCancel,
}: {
  ref: Ref<HTMLDivElement>
  chips: Chip[]
  /** Le tag en train de partir sur la roue. */
  lifted: string | null
  /** On glisse une bulle de la roue : le tiroir l'attend, ou elle est juste au-dessus. */
  removing: 'ready' | 'over' | null
  onTap: (chip: Chip) => void
  /** Le doigt, et le centre de la bulle (elle reste prise là où on l'a attrapée). */
  onLift: (chip: Chip, client: Offset, center: Offset) => void
  onDrop: () => void
  onCancel: () => void
}) {
  const press = useRef<{ chip: Chip; x: number; y: number; grip: Offset; lifted: boolean } | null>(null)
  const swallowClick = useRef(false)
  const tagOf = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>('[data-chip]')
  const chipOf = (target: EventTarget) => {
    const key = tagOf(target)?.dataset.chip
    return chips.find((chip) => chip.key === key)
  }

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      const chip = chipOf(event.target)
      swallowClick.current = false
      const ball = tagOf(event.target)?.querySelector('.drawer-ball')?.getBoundingClientRect()
      const { clientX: x, clientY: y } = event
      const grip = ball ? { x: ball.x + ball.width / 2 - x, y: ball.y + ball.height / 2 - y } : { x: 0, y: 0 }
      press.current = chip ? { chip, x, y, grip, lifted: false } : null
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const start = press.current
      if (!start) return
      const dx = event.clientX - start.x
      const up = start.y - event.clientY
      if (!start.lifted) {
        // De côté, c'est le tiroir qui défile.
        if (up < LIFT_START || up < Math.abs(dx)) return
        start.lifted = true
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Doigt déjà levé.
        }
      }
      const { clientX: x, clientY: y } = event
      onLift(start.chip, { x, y }, { x: x + start.grip.x, y: y + start.grip.y })
    },
    onPointerUp: () => {
      if (press.current?.lifted) {
        swallowClick.current = true
        onDrop()
      }
      press.current = null
    },
    onPointerCancel: () => {
      if (press.current?.lifted) onCancel()
      press.current = null
    },
    onClick: (event: React.MouseEvent) => {
      const chip = chipOf(event.target)
      if (chip && !swallowClick.current) onTap(chip)
      swallowClick.current = false
    },
  }

  return (
    <div
      ref={ref}
      className={['tag-drawer', removing && 'is-removing', removing === 'over' && 'is-over']
        .filter(Boolean)
        .join(' ')}
    >
      <p className="tag-drawer-title">
        {chips.length > 0 ? 'Glisse un tag sur la roue' : 'Tous tes tags sont déjà ici'}
      </p>
      <div className="tag-drawer-row" {...handlers}>
        {chips.map(({ key, look }) => (
          <DrawerTag key={key} id={key} {...look} gone={key === lifted} />
        ))}
      </div>
      {removing && (
        <p className="tag-drawer-remove">
          {removing === 'over' ? 'Lâche pour enlever' : 'Glisse ici pour enlever'}
        </p>
      )}
    </div>
  )
}

/** Mémorisé : pendant qu'on glisse, rien n'est redessiné ici. */
const DrawerTag = memo(function DrawerTag({
  id,
  label,
  emoji,
  color,
  folder,
  gone,
}: Chip['look'] & { id: string; gone: boolean }) {
  const ball = useBallStyle()
  return (
    <button
      type="button"
      data-chip={id}
      className={gone ? 'drawer-tag is-gone' : 'drawer-tag'}
      style={{ '--item-color': color } as CSSProperties}
      aria-label={`Ajouter ${label}`}
    >
      <span className="drawer-ball">
        {folder && <FolderDeco part="back" />}
        <span className={`folder-ball ball ball-${ball}`}>
          <Emoji char={emoji} className="fan-emoji" />
        </span>
        {folder && <FolderDeco part="front" />}
      </span>
      <span className="drawer-name">{label}</span>
    </button>
  )
})
