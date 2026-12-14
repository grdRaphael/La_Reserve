import { useEffect, useRef } from 'react'
import 'photoswipe/style.css'
import type { PhotoCard } from '../../../shared/api'
import { fitLevel } from '../../lib/compareZoom'
import { displaySize } from '../../lib/library'
import { openOverlay } from '../../lib/overlayHistory'

/**
 * La photo en grand (retours du 14/12) : elle s'ouvre entière et centrée, quelle que soit sa
 * taille, puis on pince (ou on touche deux fois) pour zoomer et on glisse pour explorer les
 * détails. Avant, la photo s'affichait « pixel pour pixel » : les petites images (prises sur
 * internet) restaient minuscules, collées en haut à gauche. On réutilise PhotoSwipe, déjà
 * là pour la visionneuse de la galerie. On ferme en glissant vers le bas, avec la croix, Échap
 * ou Espace. Le zoom à 100 % sur l'original, pour l'expo, viendra au deuxième tri (ticket n°49).
 */
export function ZoomView({ photo, onClose }: { photo: PhotoCard; onClose: () => void }) {
  // L'écran de tri se redessine souvent : on ne rouvre la visionneuse que si la photo change.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const photoRef = useRef(photo)
  photoRef.current = photo
  const url = photo.displayUrl

  useEffect(() => {
    const photo = photoRef.current
    let closed = false
    let viewer: { close: () => void; destroy: () => void } | null = null
    const done = () => {
      if (closed) return
      closed = true
      closeRef.current()
    }
    // Le geste « retour » de l'iPhone ferme la photo agrandie, au lieu de quitter le tri.
    const leaveHistory = openOverlay(() => {
      if (viewer) viewer.close()
      else done()
    })

    // La vraie taille de l'image (déjà en cache : la carte l'affiche), plutôt que celle
    // annoncée par la base, pour ne jamais déformer la photo.
    const image = new Image()
    image.src = url
    const ready = image.decode().catch(() => undefined)

    void Promise.all([import('photoswipe'), ready]).then(([{ default: PhotoSwipe }]) => {
      if (closed) return
      const size =
        image.naturalWidth > 0 ? { width: image.naturalWidth, height: image.naturalHeight } : sizeOf(photo)
      const pswp = new PhotoSwipe({
        dataSource: [{ src: url, msrc: photo.thumbUrl, ...size, alt: '' }],
        bgOpacity: 1,
        showHideAnimationType: 'fade',
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        // Toujours à la taille de l'écran, même une petite image (PhotoSwipe ne l'agrandirait pas).
        initialZoomLevel: (zoom) => fitOf(zoom),
        secondaryZoomLevel: (zoom) => fitOf(zoom) * 2.5,
        maxZoomLevel: (zoom) => fitOf(zoom) * 5,
        counter: false,
        closeTitle: 'Fermer',
        zoomTitle: 'Zoomer',
        errorMsg: "La photo n'a pas pu être chargée.",
        mainClass: 'pswp-reserve pswp-zoom',
      })
      pswp.on('uiRegister', () => {
        pswp.ui?.registerElement({
          name: 'zoom-hint',
          appendTo: 'root',
          onInit: (element) => {
            element.textContent = 'Pince ou touche deux fois pour zoomer · glisse vers le bas pour fermer'
          },
        })
      })
      pswp.on('destroy', done)
      pswp.init()
      viewer = pswp
    })

    return () => {
      leaveHistory()
      // Fermé par l'écran de tri (Espace) : on ferme PhotoSwipe sans rappeler onClose.
      if (closed) return
      closed = true
      viewer?.destroy()
    }
  }, [url])

  return null
}

/** Sans image chargée : la taille de la version affichée d'après la base (2 560 px au plus). */
function sizeOf(photo: PhotoCard): { width: number; height: number } {
  if (photo.width > 0 && photo.height > 0) return displaySize(photo.width, photo.height)
  return { width: 1600, height: 1067 }
}

type Point = { x: number; y: number }

/** Le zoom « photo entière » de PhotoSwipe (la zone peut ne pas être mesurée encore). */
function fitOf(zoom: { elementSize: Point | null; panAreaSize: Point | null }): number {
  return zoom.elementSize && zoom.panAreaSize ? fitLevel(zoom.elementSize, zoom.panAreaSize) : 1
}
