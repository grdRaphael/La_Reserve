import type { CSSProperties } from 'react'
import { type Offset, type WheelItem, wheelColor, wheelEmoji, wheelLabel } from '../../lib/wheel'

/**
 * L'éventail des sujets (ticket n°30, retour du 03/12) : une roue qui ne s'ouvre que d'un
 * côté du pouce, pour que rien ne se cache dessous. Les cases jaillissent du pouce l'une
 * après l'autre ; à chaque niveau (catégorie → famille → sujet), l'éventail se referme et
 * se rouvre avec les nouvelles cases, « Retour » en premier.
 *
 * - Appui long : on glisse le doigt sur une case sans le lever. Une catégorie s'ouvre si
 *   on s'y arrête un instant ; on relâche sur le sujet.
 * - Carte 🎯 : même éventail, au toucher. Toucher à côté le ferme.
 */
export function Fan({
  items,
  positions,
  anchor,
  active,
  level,
  interactive,
  onPick,
  onClose,
}: {
  items: WheelItem[]
  /** Place de chaque case par rapport au point de départ. */
  positions: Offset[]
  /** Point de départ de l'éventail, en px dans la zone de la photo. */
  anchor: Offset
  active: number | null
  /** Change à chaque niveau : l'éventail rejoue son apparition. */
  level: string
  interactive: boolean
  onPick: (index: number) => void
  onClose: () => void
}) {
  const reach = Math.max(...positions.map((point) => Math.hypot(point.x, point.y)), 0)
  const fan = (
    <div className={interactive ? 'fan interactive' : 'fan'} style={{ left: anchor.x, top: anchor.y }}>
      <span className="fan-glow" style={{ '--reach': `${reach}px` } as CSSProperties} />
      <div key={level} className="fan-level">
        {items.map((item, index) => {
          const position = positions[index] ?? { x: 0, y: 0 }
          const style = {
            '--x': `${position.x}px`,
            '--y': `${position.y}px`,
            '--i': index,
            '--item-color': wheelColor(item),
          } as CSSProperties
          const className = ['fan-item', item.kind === 'back' && 'back', index === active && 'active']
            .filter(Boolean)
            .join(' ')
          const key = `${item.kind}-${item.kind === 'subject' ? item.subject.id : 'id' in item ? item.id : index}`
          const content = (
            <>
              <span className="fan-emoji">{wheelEmoji(item)}</span>
              {(interactive || index === active) && <span className="fan-label">{wheelLabel(item)}</span>}
            </>
          )
          return interactive ? (
            <button key={key} type="button" className={className} style={style} onClick={() => onPick(index)}>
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
      <button type="button" className="fan-backdrop" onClick={onClose} aria-label="Fermer" />
      {fan}
    </div>
  ) : (
    <div className="fan-layer" aria-hidden="true">
      {fan}
    </div>
  )
}
