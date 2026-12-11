import { useId } from 'react'

/**
 * Les icônes des usages, en carrés d'application (retour du 11/12) : Insta reprend le carré
 * dégradé de l'application Instagram ; Expo, un carré doré avec un cadre accroché au mur.
 * Les deux vont ensemble pour « Expo + Insta ».
 */
export type UsageTile = 'insta' | 'expo'

export function UsageTiles({ tiles, size = 64 }: { tiles: UsageTile[]; size?: number }) {
  return (
    <span className="usage-tiles">
      {tiles.map((tile) =>
        tile === 'insta' ? <InstaTile key={tile} size={size} /> : <ExpoTile key={tile} size={size} />,
      )}
    </span>
  )
}

function InstaTile({ size }: { size: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="usage-tile">
      <defs>
        <radialGradient id={`${id}-glow`} cx="0.3" cy="1.07" r="1.3">
          <stop offset="0" stopColor="#fdd56b" />
          <stop offset="0.1" stopColor="#fdd56b" />
          <stop offset="0.5" stopColor="#ff543e" />
          <stop offset="1" stopColor="#c837ab" />
        </radialGradient>
        <radialGradient id={`${id}-violet`} cx="-0.17" cy="0.07" r="0.6">
          <stop offset="0" stopColor="#3771c8" />
          <stop offset="0.13" stopColor="#3771c8" />
          <stop offset="1" stopColor="#6600ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id}-glow)`} />
      <rect width="64" height="64" rx="15" fill={`url(#${id}-violet)`} />
      <rect x="15" y="15" width="34" height="34" rx="10" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="32" cy="32" r="8.5" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="41.5" cy="22.5" r="2.4" fill="#fff" />
    </svg>
  )
}

function ExpoTile({ size }: { size: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="usage-tile">
      <defs>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#ffd86b" />
          <stop offset="1" stopColor="#f08a24" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id}-gold)`} />
      {/* Le fil et le clou : le cadre est accroché au mur, comme dans une expo. */}
      <path d="M21 25 32 14.5 43 25" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
      <circle cx="32" cy="14" r="2.6" fill="#fff" />
      <rect x="14" y="24" width="36" height="27" rx="3.5" fill="none" stroke="#fff" strokeWidth="4" />
      {/* La photo dans le cadre : une montagne et le soleil. */}
      <path d="M19.5 46.5 28 36.5l5 5.5 4-4 7.5 8.5z" fill="#fff" />
      <circle cx="39" cy="31.5" r="3" fill="#fff" />
    </svg>
  )
}
