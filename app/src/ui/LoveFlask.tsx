import { type CSSProperties, useId } from 'react'

/** Un cœur de 48 × 44 : le flacon que le liquide remplit. */
const HEART =
  'M24 42C9 31 2 23 2 13.5 2 6.5 7.5 2 13.5 2 18 2 21.5 4.5 24 8.5 26.5 4.5 30 2 34.5 2 40.5 2 46 6.5 46 13.5 46 23 39 31 24 42Z'

/** Deux vagues de 48 de large, côte à côte : en glissant de 48, la boucle ne se voit pas. */
const WAVE = 'M0 0Q12 -3 24 0T48 0T72 0T96 0V60H0Z'

/**
 * Le cœur en verre de « Waouh » (retours des 18 et 22/12). Presque vide tant qu'on glisse, il se
 * remplit pendant qu'on tient la photo dans la zone, et se vide si on en sort. Le niveau est une
 * transition CSS : elle repart d'elle-même de l'endroit où le liquide se trouve.
 */
export function LoveFlask({ state, ms = 0 }: { state: 'idle' | 'filling' | 'full'; ms?: number }) {
  const clip = useId()
  return (
    <span className={`love-flask ${state}`} style={{ '--pour': `${Math.round(ms)}ms` } as CSSProperties}>
      <svg viewBox="0 0 48 44" width="48" height="44" aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <path d={HEART} />
          </clipPath>
        </defs>
        <path d={HEART} className="love-flask-glass" />
        <g clipPath={`url(#${clip})`}>
          <g className="love-flask-level">
            <path d={WAVE} className="love-flask-wave back" />
            <path d={WAVE} className="love-flask-wave front" />
            <circle className="love-flask-bubble" cx="15" cy="16" r="1.6" />
            <circle className="love-flask-bubble" cx="29" cy="22" r="1.2" />
            <circle className="love-flask-bubble" cx="22" cy="12" r="1" />
          </g>
        </g>
        <path d="M9 9.5C10.5 7 13 6 15.5 6.4" className="love-flask-shine" />
        <path d={HEART} className="love-flask-rim" />
      </svg>
    </span>
  )
}
