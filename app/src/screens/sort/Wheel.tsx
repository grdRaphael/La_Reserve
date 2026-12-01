import type { CSSProperties } from 'react'
import { type WheelItem, wheelColor, wheelEmoji, wheelLabel, wheelPosition } from '../../lib/wheel'

/**
 * La roue (ticket n°30). Deux façons de s'en servir :
 * - appui long sur la photo, on glisse vers une case sans lever le doigt (la roue suit le
 *   doigt d'un niveau à l'autre), on relâche sur le sujet ;
 * - la carte 🎯 de la main : la roue s'ouvre au centre et se manipule par taps.
 */
export function Wheel({
  items,
  center,
  active,
  title,
  interactive,
  onPick,
  onBack,
}: {
  items: WheelItem[]
  /** Centre de la roue, en px dans la zone de la photo. */
  center: { x: number; y: number }
  active: number | null
  /** Niveau affiché au centre (« Animaux », « Big Five »…) quand rien n'est visé. */
  title: string
  interactive: boolean
  onPick: (index: number) => void
  onBack: () => void
}) {
  const aimed = active === null ? null : items[active]
  const body = (
    <>
      <span className="wheel-disc" />
      {items.map((item, index) => {
        const position = wheelPosition(index, items.length)
        const style = {
          '--item-color': wheelColor(item),
          transform: `translate(calc(${position.x}px - 50%), calc(${position.y}px - 50%))`,
        } as CSSProperties
        const className = index === active ? 'wheel-item active' : 'wheel-item'
        const content = (
          <>
            <span className="wheel-emoji">{wheelEmoji(item)}</span>
            <span className="wheel-label">{wheelLabel(item)}</span>
          </>
        )
        const key = `${item.kind}-${item.kind === 'subject' ? item.subject.id : 'id' in item ? item.id : index}`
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
      {interactive ? (
        <button type="button" className="wheel-center" onClick={onBack} aria-label="Revenir ou fermer">
          {title}
          <small>✕</small>
        </button>
      ) : (
        <span className="wheel-center">{aimed ? wheelLabel(aimed) : title}</span>
      )}
    </>
  )
  const position = { left: center.x, top: center.y }
  return interactive ? (
    <div className="wheel interactive" style={position} role="dialog" aria-label={`Roue : ${title}`}>
      {body}
    </div>
  ) : (
    <div className="wheel" style={position} aria-hidden="true">
      {body}
    </div>
  )
}
