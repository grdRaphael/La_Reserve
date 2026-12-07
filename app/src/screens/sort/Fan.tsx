import { type CSSProperties, type ReactNode, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useBallStyle } from '../../lib/useBallStyle'
import {
  bubbleDiameter,
  FAN_ITEM,
  isFolderItem,
  type Offset,
  type Peek,
  shortLabel,
  type WheelItem,
  wheelColor,
  wheelEmoji,
  wheelLabel,
} from '../../lib/wheel'
import { Emoji } from '../../ui/Emoji'
import { FolderDeco } from './FolderDeco'
import { WheelTitle } from './WheelTitle'

/** Écart entre la bulle et le nom qui s'enroule autour. */
const LABEL_GAP = 6
/** Le nom couvre au plus cet angle de chaque côté (en degrés) : il ne touche pas les voisins. */
const LABEL_HALF_SPAN = 68
/**
 * Hauteur des lettres du nom (police de 11-12 px). En bas de la case, le nom se lit dans
 * l'autre sens : ses lettres pendent alors vers la case au lieu de s'en éloigner. On
 * l'écarte d'autant pour garder le même espace qu'en haut (retour du 06/12).
 */
const LABEL_CAP = 8
/** Durée d'un appui long sur une case (ms). */
const LONG_PRESS_MS = 480

/**
 * Chemin en arc pour le nom d'une case : du côté opposé au pouce (là où le doigt ne le
 * cache pas), et toujours lisible à l'endroit (en haut, de gauche à droite ; en bas aussi).
 */
function labelArc(position: Offset, item: number): { path: string; box: number } {
  const diameter = bubbleDiameter(item)
  const base = diameter / 2 + LABEL_GAP
  const cap = LABEL_CAP * (diameter / bubbleDiameter(FAN_ITEM))
  const box = (base + cap + 14) * 2
  const outward = Math.atan2(position.y, position.x)
  const half = (LABEL_HALF_SPAN * Math.PI) / 180
  const center = box / 2
  // Vers le bas : l'arc se lit dans l'autre sens, sinon le texte serait à l'envers.
  const below = Math.sin(outward) > 0.75
  const radius = below ? base + cap : base
  const point = (angle: number) =>
    `${(center + Math.cos(angle) * radius).toFixed(1)} ${(center + Math.sin(angle) * radius).toFixed(1)}`
  const start = below ? outward + half : outward - half
  const end = below ? outward - half : outward + half
  return { path: `M ${point(start)} A ${radius} ${radius} 0 0 ${below ? 0 : 1} ${point(end)}`, box }
}

/**
 * L'éventail des sujets (ticket n°30) : une roue qui ne s'ouvre que d'un côté du pouce,
 * pour que rien ne se cache dessous. Les cases jaillissent du pouce l'une après l'autre ;
 * chaque nom s'enroule autour de sa case, du côté extérieur. À chaque niveau (catégorie →
 * famille → sujet), l'éventail rejoue son apparition. Le titre du niveau s'écrit le long du cercle.
 *
 * - Appui long : on glisse le doigt sur une case sans le lever ; s'arrêter un instant sur
 *   une catégorie l'ouvre ; on relâche sur le sujet.
 * - Carte 🎯 : même éventail, au toucher. Toucher à côté le ferme.
 */
export function Fan({
  items,
  positions,
  anchor,
  active,
  appliedIds,
  level,
  interactive,
  onPick,
  onLongPress,
  onClose,
  variant = 'fan',
  itemSize = FAN_ITEM,
  overlay = false,
  trail = [],
  handedOff = false,
}: {
  /** La roue se modifie par-dessus (WheelEdit) : celle-ci ne garde que le doigt posé. */
  handedOff?: boolean
  /** Par-dessus toute la page, cartes comprises, sur un fond adouci ; `anchor` est alors dans l'écran. */
  overlay?: boolean
  /** Le chemin jusqu'à ce niveau : le dernier nom devient le titre de la roue. */
  trail?: string[]
  /** Place d'une case : la bulle suit (réglage « Taille des bulles »). */
  itemSize?: number
  /** Habillage (retour du 06/12) : éventail, éventail en verre, ou anneau autour du doigt. */
  variant?: 'fan' | 'glass' | 'ring'
  items: WheelItem[]
  /** Place de chaque case par rapport au point de départ. */
  positions: Offset[]
  /** Point de départ de l'éventail, en px dans la zone de la photo. */
  anchor: Offset
  active: number | null
  /** Étiquettes perso déjà posées sur la photo : leur case porte un ✓. */
  appliedIds?: Set<string>
  /** Change à chaque niveau : l'éventail rejoue son apparition. */
  level: string
  /** Doigt levé : les cases se touchent. Doigt posé : on glisse dessus. */
  interactive: boolean
  onPick: (index: number) => void
  /** Appui long sur une case (retour du 06/12) : la mettre dans la roue de départ, la retirer… */
  onLongPress?: (index: number) => void
  onClose: () => void
}) {
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressed = useRef(false)
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current)
    pressTimer.current = null
  }

  // Le milieu de l'éventail : le titre s'y écrit, et le fond s'y assombrit le plus.
  const count = Math.max(positions.length, 1)
  const middle = {
    x: positions.reduce((sum, point) => sum + point.x, 0) / count,
    y: positions.reduce((sum, point) => sum + point.y, 0) / count,
  }
  const radius = Math.hypot(positions[0]?.x ?? 0, positions[0]?.y ?? 0)

  const fan = (
    <div
      className={variant === 'fan' ? 'fan' : `fan ${variant}`}
      style={{ left: anchor.x, top: anchor.y, '--bubble': `${bubbleDiameter(itemSize)}px` } as CSSProperties}
    >
      <div key={level} className="fan-level">
        {variant === 'ring' ? (
          trail.length > 0 && (
            <p className="ring-title" aria-hidden="true">
              {trail.at(-1)}
            </p>
          )
        ) : (
          <WheelTitle
            names={trail}
            center={{ x: 0, y: 0 }}
            radius={radius - bubbleDiameter(itemSize) / 2 - 24}
            angle={Math.atan2(middle.y, middle.x)}
            fontSize={18}
          />
        )}
        {items.map((item, index) => {
          const position = positions[index] ?? { x: 0, y: 0 }
          const key = `${item.kind}-${item.kind === 'subject' ? item.subject.id : 'id' in item ? item.id : index}`
          const pathId = `fan-arc-${level.replace(/[^a-z0-9]/gi, '-')}-${index}`
          const style = {
            '--x': `${position.x}px`,
            '--y': `${position.y}px`,
            '--i': index,
            '--item-color': wheelColor(item),
          } as CSSProperties
          const applied = item.kind === 'quick' && (appliedIds?.has(item.tag.id) ?? false)
          const className = ['fan-item', index === active && 'active', applied && 'applied']
            .filter(Boolean)
            .join(' ')
          const content = (
            <BubbleFace
              pathId={pathId}
              position={position}
              label={shortLabel(wheelLabel(item))}
              emoji={wheelEmoji(item)}
              applied={applied}
              folder={isFolderItem(item)}
              peek={isFolderItem(item) ? item.peek : undefined}
              itemSize={itemSize}
            />
          )
          // Toujours un bouton, doigt posé ou levé : rien n'est reconstruit quand on lève le
          // doigt, donc l'éventail ne réapparaît pas une deuxième fois.
          return (
            <button
              key={key}
              type="button"
              className={className}
              style={style}
              onPointerDown={() => {
                if (!onLongPress) return
                cancelPress()
                pressTimer.current = setTimeout(() => {
                  pressTimer.current = null
                  longPressed.current = true
                  onLongPress(index)
                }, LONG_PRESS_MS)
              }}
              onPointerUp={cancelPress}
              onPointerLeave={cancelPress}
              onPointerCancel={cancelPress}
              onClick={() => {
                // Le « clic » qui suit un appui long ne choisit pas la case.
                if (longPressed.current) {
                  longPressed.current = false
                  return
                }
                onPick(index)
              }}
              tabIndex={interactive ? 0 : -1}
              aria-label={wheelLabel(item)}
            >
              {content}
            </button>
          )
        })}
      </div>
    </div>
  )
  const layer = (
    <div
      className={['fan-layer', interactive && 'interactive', overlay && 'overlay', handedOff && 'handed-off']
        .filter(Boolean)
        .join(' ')}
      role="dialog"
      aria-label={trail.length > 0 ? `Choisir un tag : ${trail.join(' › ')}` : 'Choisir un tag'}
    >
      <button
        type="button"
        className="fan-backdrop"
        onClick={onClose}
        aria-label="Fermer la roue"
        tabIndex={interactive ? 0 : -1}
      />
      {fan}
    </div>
  )
  if (!overlay) return layer
  return createPortal(
    <>
      <div
        className="wheel-veil"
        style={
          {
            '--veil-x': `${anchor.x + middle.x / 2}px`,
            '--veil-y': `${anchor.y + middle.y / 2}px`,
          } as CSSProperties
        }
        aria-hidden="true"
      />
      {layer}
    </>,
    document.body,
  )
}

/** Une case de la roue : la bille et son nom courbé autour (partagée avec WheelEdit). */
export function BubbleFace({
  pathId,
  position,
  label,
  emoji,
  applied = false,
  folder = false,
  peek,
  icon,
  itemSize = FAN_ITEM,
}: {
  pathId: string
  /** Place de la case par rapport au pouce : le nom se met du côté extérieur. */
  position: Offset
  label: string
  emoji: string
  applied?: boolean
  /** Un dossier, et ses premières bulles. */
  folder?: boolean
  peek?: Peek[]
  /** À la place de l'emoji. */
  icon?: ReactNode
  itemSize?: number
}) {
  const arc = labelArc(position, itemSize)
  const ball = useBallStyle()
  return (
    <>
      <svg
        className="fan-ring"
        width={arc.box}
        height={arc.box}
        viewBox={`0 0 ${arc.box} ${arc.box}`}
        aria-hidden="true"
      >
        <defs>
          <path id={pathId} d={arc.path} />
        </defs>
        <text className="fan-ring-text">
          <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
            {label}
          </textPath>
        </text>
      </svg>
      {folder && <FolderDeco part="back" peek={peek} position={position} />}
      <span className={`fan-bubble ball ball-${ball}`}>
        {icon ?? <Emoji char={emoji} className="fan-emoji" />}
        {applied && (
          <span className="fan-check" aria-hidden="true">
            ✓
          </span>
        )}
      </span>
      {folder && <FolderDeco part="front" peek={peek} position={position} />}
    </>
  )
}
