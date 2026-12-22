import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Toaster as SileoToaster, sileo } from 'sileo'
import { Toaster as SonnerToaster, toast } from 'sonner'
import type { PhotoCard } from '../../../shared/api'
import { vibrate } from '../../lib/sound'
import type { ToastStyle } from '../../lib/useToastStyle'
import { Emoji } from '../../ui/Emoji'

/** Le temps de le lire et de le toucher (ms). */
const STAY = 6000
const TITLE = 'Gardée sans tag'
const TEXT = 'On lui en met un ?'

/**
 * Photo gardée sans tag (demandes du 22/12) : un toast de bibliothèque, sous la barre du haut.
 * Une autre photo sans tag met à jour le toast affiché au lieu d'en empiler un second.
 */
export default function UntaggedToast({
  photo,
  look,
  onTag,
  onClose,
}: {
  /** Rien à dire : pas de photo. */
  photo: PhotoCard | null
  look: ToastStyle
  onTag: () => void
  onClose: () => void
}) {
  const [spot, setSpot] = useState({ top: 0, middle: 0 })
  const live = useRef({ onTag, onClose })
  live.current = { onTag, onClose }

  // Juste sous la barre du haut et centré sur la photo, quel que soit l'écran.
  useEffect(() => {
    const measure = () => {
      const stage = document.querySelector('.sort-stage')?.getBoundingClientRect()
      if (stage) setSpot({ top: stage.top, middle: stage.left + stage.width / 2 })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useEffect(() => {
    if (!photo) return
    const button = () => {
      vibrate()
      live.current.onTag()
    }
    show(look, photo, button)
    const timer = setTimeout(() => live.current.onClose(), STAY)
    return () => clearTimeout(timer)
  }, [photo, look])

  useEffect(() => {
    if (!photo) hide()
  }, [photo])
  useEffect(() => hide, [])

  return createPortal(
    <div className="toasts" style={{ '--toast-middle': `${spot.middle}px` } as CSSProperties}>
      {look === 'sonner' ? (
        <SonnerToaster
          position="top-center"
          offset={{ top: spot.top + 12 }}
          mobileOffset={{ top: spot.top + 12 }}
          visibleToasts={1}
        />
      ) : (
        <SileoToaster position="top-center" offset={{ top: spot.top }} />
      )}
    </div>,
    document.body,
  )
}

/** Le toast Sileo affiché. Fermé, son nom ne ressert pas : Sileo effacerait aussi le suivant. */
let shown: { id: string; until: number } | null = null

function show(look: ToastStyle, photo: PhotoCard, onClick: () => void) {
  const thumb = <img className="toast-thumb" src={photo.thumbUrl} alt="" />
  if (look === 'sonner') {
    toast(TITLE, {
      id: 'untagged',
      description: TEXT,
      icon: thumb,
      duration: STAY,
      action: { label: 'Taguer', onClick },
    })
    return
  }
  const id = shown && performance.now() < shown.until ? shown.id : `untagged-${photo.id}-${Date.now()}`
  shown = { id, until: performance.now() + STAY - 100 }
  const options = {
    id,
    title: TITLE,
    description: (
      <>
        {thumb}
        <span className="toast-text">{TEXT}</span>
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
  toast.dismiss('untagged')
  if (shown) sileo.dismiss(shown.id)
  shown = null
}
