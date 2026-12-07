import type { CSSProperties } from 'react'
import { isLightColor } from '../../lib/cardColor'
import { CardFace } from './CardFace'

export type FanCard = {
  id: string
  label: string
  emoji: string | null
  color: string | null
  count: number | null
}

/** Où se pose chaque carte ; à trois, la première est au milieu, devant les deux autres. */
const SIDES: Record<number, string[]> = {
  1: ['middle'],
  2: ['left', 'right'],
  3: ['middle', 'left', 'right'],
}

/** Une à trois cartes à collectionner en éventail (accueil, fin de partie, palier). */
export function CardFan({ cards }: { cards: FanCard[] }) {
  const sides = SIDES[cards.length] ?? []
  return (
    <div className={cards.length === 2 ? 'card-fan pair' : 'card-fan'} aria-hidden="true">
      {cards.map((card, index) => {
        const color = card.color ?? '#8D99AE'
        return (
          <div
            key={card.id}
            className={['hand-card', sides[index], isLightColor(color) && 'light'].filter(Boolean).join(' ')}
            style={{ '--card-color': color } as CSSProperties}
          >
            <CardFace label={card.label} emoji={card.emoji} count={card.count} />
          </div>
        )
      })}
    </div>
  )
}
