import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sileo, Toaster } from 'sileo'
import type { PhotoCard } from '../../../shared/api'
import { vibrate } from '../../lib/sound'
import { Emoji } from '../../ui/Emoji'

/** Le temps de le lire et de le toucher (ms). */
const STAY = 6000
/** La bulle ouverte, et la marge que Sileo laisse autour (px). */
const BUBBLE = 98
const MARGIN = 12

/**
 * Photo gardée sans tag (demandes du 22/12) : la bulle de Sileo prend la place de la barre du haut,
 * qui s'efface le temps du message (styles.css). Elle ne chevauche donc rien, et la photo suivante
 * reste entière. Une autre photo sans tag met à jour la même bulle.
 */
export default function UntaggedToast({
  photo,
  onTag,
  onClose,
}: {
  /** Rien à dire : pas de photo. */
  photo: PhotoCard | null
  onTag: () => void
  onClose: () => void
}) {
  const [spot, setSpot] = useState({ top: 0, middle: 0, overStats: false })
  const live = useRef({ onTag, onClose })
  live.current = { onTag, onClose }

  // À hauteur des boutons du haut, centré sur la photo. La place des compteurs dépend de la photo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: à mesurer de nouveau pour chaque photo
  useLayoutEffect(() => {
    const measure = () => {
      const bar = document.querySelector('.sort-top > *')?.getBoundingClientRect()
      const stage = document.querySelector('.sort-stage')?.getBoundingClientRect()
      const stats = document.querySelector('.sort-stats')?.getBoundingClientRect()
      if (!bar || !stage) return
      const top = Math.max(0, bar.top - 8)
      setSpot({
        top: top - MARGIN,
        middle: stage.left + stage.width / 2,
        overStats: stats !== undefined && stats.top < top + BUBBLE,
      })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [photo])

  useEffect(() => {
    if (!photo) return
    show(photo, () => {
      vibrate()
      live.current.onTag()
    })
    const timer = setTimeout(() => live.current.onClose(), STAY)
    return () => clearTimeout(timer)
  }, [photo])

  useEffect(() => {
    if (!photo) hide()
  }, [photo])
  useEffect(() => hide, [])

  return createPortal(
    <div
      className={spot.overStats ? 'toasts over-stats' : 'toasts'}
      style={{ '--toast-middle': `${spot.middle}px` } as CSSProperties}
    >
      {/* Sileo ignore un décalage de 0 : toujours une longueur écrite. */}
      <Toaster position="top-center" offset={{ top: `${spot.top}px` }} />
    </div>,
    document.body,
  )
}

/** La bulle affichée. Fermée, son nom ne ressert pas : Sileo effacerait aussi la suivante. */
let shown: { id: string; until: number } | null = null

function show(photo: PhotoCard, onClick: () => void) {
  const id = shown && performance.now() < shown.until ? shown.id : `untagged-${photo.id}-${Date.now()}`
  shown = { id, until: performance.now() + STAY - 100 }
  const options = {
    id,
    title: 'Gardée sans tag',
    description: (
      <>
        <img className="toast-thumb" src={photo.thumbUrl} alt="" />
        <span className="toast-text">On lui en met un ?</span>
      </>
    ),
    icon: <Emoji char="🏷️" />,
    fill: 'var(--toast-fill)',
    duration: STAY,
    autopilot: { expand: 150, collapse: STAY - 700 },
    button: { title: 'Taguer', onClick },
  }
  sileo.action(options)
}

function hide() {
  if (shown) sileo.dismiss(shown.id)
  shown = null
}
