import { type CSSProperties, useId } from 'react'
import type { Offset } from '../../lib/wheel'

/**
 * Le nom de la catégorie ouverte, écrit le long du cercle de la roue (retour du 07/12, à la
 * place de la pilule du haut), comme les titres courbés des montres Wear OS :
 * https://developer.android.com/design/ui/wear/guides/styles/typography/apply
 * Le haut des lettres regarde vers l'extérieur du cercle.
 */
export function WheelTitle({
  names,
  center,
  radius,
  angle,
  fontSize,
  rim = false,
}: {
  /** Du plus large au plus précis : « Animaux », « Herbivores ». */
  names: string[]
  /** Centre du cercle, dans le repère de l'élément parent. */
  center: Offset
  /** Rayon de la ligne sur laquelle les lettres sont posées. */
  radius: number
  /** Direction du milieu du titre, vue du centre (radians, vers le bas en positif). */
  angle: number
  fontSize: number
  /** Prolonge le titre d'un trait fin qui suit le cercle et s'efface : le titre en fait partie. */
  rim?: boolean
}) {
  const id = useId()
  const name = names.at(-1)
  if (!name || radius <= 0) return null
  // Presque un demi-cercle de chaque côté : le titre a toujours la place de s'écrire.
  const reach = Math.min(Math.PI * 0.95, 700 / radius)
  // Le trait suit le milieu des lettres ; la largeur du titre est estimée.
  const rimRadius = radius + fontSize * 0.3
  const gap = (name.length * fontSize * 0.33 + 16) / radius
  const tail = gap + 130 / radius
  const onRim = (at: number) => ({ x: Math.cos(at) * rimRadius, y: Math.sin(at) * rimRadius })
  const point = (at: number) => `${(Math.cos(at) * radius).toFixed(1)} ${(Math.sin(at) * radius).toFixed(1)}`
  const path = `M ${point(angle - reach)} A ${radius} ${radius} 0 ${reach > Math.PI / 2 ? 1 : 0} 1 ${point(angle + reach)}`
  return (
    <svg
      className="wheel-title"
      style={{ left: center.x, top: center.y, '--title-size': `${fontSize}px` } as CSSProperties}
      width="1"
      height="1"
      aria-hidden="true"
    >
      <path id={id} d={path} fill="none" />
      {rim &&
        ([-1, 1] as const).map((side) => {
          const from = onRim(angle + side * gap)
          const to = onRim(angle + side * tail)
          return (
            <g key={side}>
              <linearGradient
                id={`${id}${side}`}
                gradientUnits="userSpaceOnUse"
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
              >
                <stop offset="0" stopColor="#fff" stopOpacity="0.75" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <path
                d={`M ${from.x} ${from.y} A ${rimRadius} ${rimRadius} 0 0 ${side === 1 ? 1 : 0} ${to.x} ${to.y}`}
                fill="none"
                stroke={`url(#${id}${side})`}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          )
        })}
      <text>
        <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">
          {name}
        </textPath>
      </text>
    </svg>
  )
}
