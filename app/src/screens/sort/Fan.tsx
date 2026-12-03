import type { CSSProperties } from 'react'
import {
  FAN_ITEM,
  type Offset,
  shortLabel,
  type WheelItem,
  wheelColor,
  wheelEmoji,
  wheelLabel,
} from '../../lib/wheel'

/** Rayon du cercle sur lequel le nom s'enroule autour de la case. */
const LABEL_RADIUS = FAN_ITEM / 2 + 9
/** Le nom couvre au plus cet angle de chaque côté (en degrés) : il ne touche pas les voisins. */
const LABEL_HALF_SPAN = 68
const SVG_SIZE = (LABEL_RADIUS + 14) * 2

/**
 * Chemin en arc pour le nom d'une case : du côté opposé au pouce (là où le doigt ne le
 * cache pas), et toujours lisible à l'endroit (en haut, de gauche à droite ; en bas aussi).
 */
export function labelArc(position: Offset): string {
  const outward = Math.atan2(position.y, position.x)
  const half = (LABEL_HALF_SPAN * Math.PI) / 180
  const center = SVG_SIZE / 2
  const point = (angle: number) =>
    `${(center + Math.cos(angle) * LABEL_RADIUS).toFixed(1)} ${(center + Math.sin(angle) * LABEL_RADIUS).toFixed(1)}`
  // Vers le bas : l'arc se lit dans l'autre sens, sinon le texte serait à l'envers.
  const below = Math.sin(outward) > 0.75
  const start = below ? outward + half : outward - half
  const end = below ? outward - half : outward + half
  return `M ${point(start)} A ${LABEL_RADIUS} ${LABEL_RADIUS} 0 0 ${below ? 0 : 1} ${point(end)}`
}

/**
 * L'éventail des sujets (ticket n°30) : une roue qui ne s'ouvre que d'un côté du pouce,
 * pour que rien ne se cache dessous. Les cases jaillissent du pouce l'une après l'autre ;
 * chaque nom s'enroule autour de sa case, du côté extérieur. À chaque niveau (catégorie →
 * famille → sujet), l'éventail rejoue son apparition. « ‹ Retour » est dans le titre, en haut.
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
  controls,
  canGoBack,
  level,
  interactive,
  onPick,
  onBack,
  onClose,
}: {
  items: WheelItem[]
  /** Place de chaque case par rapport au point de départ. */
  positions: Offset[]
  /** Point de départ de l'éventail, en px dans la zone de la photo. */
  anchor: Offset
  active: number | 'back' | 'close' | null
  /** ✕ Fermer au point de départ, ‹ Retour juste à côté, vers l'éventail. */
  controls: { close: Offset; back: Offset }
  canGoBack: boolean
  /** Change à chaque niveau : l'éventail rejoue son apparition. */
  level: string
  interactive: boolean
  onPick: (index: number) => void
  onBack: () => void
  onClose: () => void
}) {
  const reach = Math.max(...positions.map((point) => Math.hypot(point.x, point.y)), 0)
  const fan = (
    <div className={interactive ? 'fan interactive' : 'fan'} style={{ left: anchor.x, top: anchor.y }}>
      <span className="fan-glow" style={{ '--reach': `${reach}px` } as CSSProperties} />
      <div key={level} className="fan-level">
        <FanControl
          kind="close"
          position={controls.close}
          active={active === 'close'}
          interactive={interactive}
          onPress={onClose}
        />
        {canGoBack && (
          <FanControl
            kind="back"
            position={controls.back}
            active={active === 'back'}
            interactive={interactive}
            onPress={onBack}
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
          const className = index === active ? 'fan-item active' : 'fan-item'
          const content = (
            <>
              <svg
                className="fan-ring"
                width={SVG_SIZE}
                height={SVG_SIZE}
                viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
                aria-hidden="true"
              >
                <defs>
                  <path id={pathId} d={labelArc(position)} />
                </defs>
                <text className="fan-ring-text">
                  <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
                    {shortLabel(wheelLabel(item))}
                  </textPath>
                </text>
              </svg>
              <span className="fan-bubble">
                <span className="fan-emoji">{wheelEmoji(item)}</span>
              </span>
            </>
          )
          return interactive ? (
            <button
              key={key}
              type="button"
              className={className}
              style={style}
              onClick={() => onPick(index)}
              aria-label={wheelLabel(item)}
            >
              {content}
            </button>
          ) : (
            <span key={key} className={className} style={style}>
              {content}
            </span>
          )
        })}
      </div>
    </div>
  )
  return interactive ? (
    <div className="fan-layer" role="dialog" aria-label="Choisir un sujet">
      <button type="button" className="fan-backdrop" onClick={onClose} aria-label="Fermer la roue" />
      {fan}
    </div>
  ) : (
    <div className="fan-layer" aria-hidden="true">
      {fan}
    </div>
  )
}

/** ✕ Fermer et ‹ Retour, au centre de l'éventail : plus petits, sans couleur de sujet. */
function FanControl({
  kind,
  position,
  active,
  interactive,
  onPress,
}: {
  kind: 'close' | 'back'
  position: Offset
  active: boolean
  interactive: boolean
  onPress: () => void
}) {
  const style = { '--x': `${position.x}px`, '--y': `${position.y}px`, '--i': 0 } as CSSProperties
  const className = ['fan-control', kind, active && 'active'].filter(Boolean).join(' ')
  const label = kind === 'close' ? 'Fermer' : 'Retour'
  const content = (
    <>
      <span className="fan-control-icon" aria-hidden="true">
        {kind === 'close' ? '✕' : '‹'}
      </span>
      <span className="fan-control-label">{label}</span>
    </>
  )
  return interactive ? (
    <button type="button" className={className} style={style} onClick={onPress} aria-label={label}>
      {content}
    </button>
  ) : (
    <span className={className} style={style}>
      {content}
    </span>
  )
}
