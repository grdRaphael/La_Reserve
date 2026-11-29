import { useEffect, useRef } from 'react'
import type { PhotoCard } from '../../../shared/api'

/**
 * La photo « en vrai » : un pixel de l'image = un pixel de l'écran, pour repérer un flou
 * évident. On se promène dedans avec le doigt ; un tap referme. Le zoom à 100 % sur
 * l'original, pour l'expo, se fera au deuxième tri sur la version HD (ticket n°49).
 */
export function ZoomView({ photo, onClose }: { photo: PhotoCard; onClose: () => void }) {
  const scroller = useRef<HTMLButtonElement>(null)

  // On ouvre au centre de la photo.
  const centre = () => {
    const element = scroller.current
    if (!element) return
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Taille d'affichage : la largeur réelle de l'image divisée par la densité de l'écran.
  const ratio = window.devicePixelRatio || 1
  return (
    <button ref={scroller} type="button" className="zoom-view" onClick={onClose} aria-label="Fermer le zoom">
      <img
        src={photo.displayUrl}
        alt=""
        draggable={false}
        onLoad={(event) => {
          const image = event.currentTarget
          image.style.width = `${image.naturalWidth / ratio}px`
          centre()
        }}
      />
      <span className="zoom-hint">Glisse pour explorer · touche pour fermer</span>
    </button>
  )
}
