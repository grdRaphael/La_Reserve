import type { CSSProperties } from 'react'
import { Emoji } from '../../ui/Emoji'

export type Sticker = {
  key: string
  emoji: string
  label: string
  color: string
  /** Position sur la photo, en %. */
  at: { x: number; y: number }
}

const ANGLES = [-9, 7, -4, 10, -12, 5]

/**
 * Autocollants posés sur la photo (ticket n°30) : l'emoji découpé avec un épais bord
 * blanc, comme les autocollants de Messages sur iPhone, et son nom sur une étiquette. Il
 * arrive d'en haut, s'écrase et rebondit ; un reflet passe dessus.
 */
export function Stickers({ stickers }: { stickers: Sticker[] }) {
  return (
    <div className="stickers" aria-hidden="true">
      {stickers.map((sticker, index) => (
        <span
          key={sticker.key}
          className="sticker"
          style={
            {
              '--sticker-color': sticker.color,
              '--sticker-angle': `${ANGLES[index % ANGLES.length] ?? 0}deg`,
              left: `${sticker.at.x}%`,
              top: `${sticker.at.y}%`,
            } as CSSProperties
          }
        >
          <Emoji char={sticker.emoji} className="sticker-emoji" />
          <span className="sticker-label">{sticker.label}</span>
        </span>
      ))}
    </div>
  )
}
