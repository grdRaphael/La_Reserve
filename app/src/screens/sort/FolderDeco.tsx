import type { CSSProperties } from 'react'
import { useBallStyle } from '../../lib/useBallStyle'
import { useFolderStyle } from '../../lib/useFolderStyle'
import type { Offset, Peek } from '../../lib/wheel'
import type { FolderStyleId } from '../../lib/wheelStyles'
import { Emoji } from '../../ui/Emoji'

/** Les bulles rangées dedans qu'on montre (celles d'un dossier vide restent sans icône). */
const inside = (peek: Peek[] | undefined, count: number): Partial<Peek>[] =>
  peek?.length ? peek.slice(0, count) : Array.from({ length: count }, () => ({}))

const tint = (color?: string) => (color ? ({ '--item-color': color } as CSSProperties) : undefined)

/**
 * Ce qui distingue un dossier d'un tag, autour de sa bulle (retour du 07/12) : `back` se met
 * avant la bulle, `front` après. Le style se choisit dans Réglages (« Aspect des dossiers »).
 */
export function FolderDeco({
  part,
  peek,
  style: forced,
  position,
}: {
  part: 'back' | 'front'
  peek?: Peek[]
  style?: FolderStyleId
  /** Dans l'éventail : la place de la bulle autour du doigt. La pile penche vers lui, loin du nom. */
  position?: Offset
}) {
  const ball = useBallStyle()
  const chosen = useFolderStyle()
  const style = forced ?? chosen
  const className = `folder-deco folder-${style} is-${part}${position ? ' is-centered' : ''}`
  if (style === 'pile' && part === 'back') {
    const far = position && Math.hypot(position.x, position.y)
    const lean = far
      ? ({
          '--lean-x': `${(-13 * position.x) / far}%`,
          '--lean-y': `${(-13 * position.y) / far}%`,
        } as CSSProperties)
      : undefined
    return (
      <span className={className} style={lean} aria-hidden="true">
        {inside(peek, 2)
          .reverse()
          .map(({ color }, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: deux bulles décoratives, jamais réordonnées
              key={index}
              className={`ball ball-${ball}`}
              style={tint(color)}
            />
          ))}
      </span>
    )
  }
  if (style === 'ring' && part === 'back') {
    const segments = Math.min(8, peek?.length || 1)
    return (
      <span className={className} style={{ '--segments': segments } as CSSProperties} aria-hidden="true" />
    )
  }
  if (style === 'planet') return <span className={className} aria-hidden="true" />
  if (style === 'moons' && part === 'front') {
    return (
      <span className={className} aria-hidden="true">
        {inside(peek, 3).map(({ emoji, color }, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: trois bulles décoratives, jamais réordonnées
            key={index}
            className={`ball ball-${ball}`}
            style={tint(color)}
          >
            {emoji && <Emoji char={emoji} className="folder-moon" />}
          </span>
        ))}
      </span>
    )
  }
  return null
}
