import PhotoSwipe from 'photoswipe'
import 'photoswipe/style.css'
import type { LibraryPhoto } from '../../../shared/api'
import { displaySize } from '../../lib/library'
import { buildChrome, type PhotoInfo, type ViewerAction } from './viewerChrome'
import { attachMotion, type ViewerMotion } from './viewerMotion'

export type { PhotoInfo, ViewerAction } from './viewerChrome'

/** La grille d'où vient la photo. */
export type ViewerGrid = {
  /** La vignette, pour que la photo s'ouvre depuis elle et y retourne. */
  tileFor: (photoId: string) => HTMLElement | null
  /** Amener la vignette à l'écran, pendant qu'elle est cachée derrière la photo. */
  reveal: (photoId: string) => void
}

export type ViewerOptions = {
  photos: LibraryPhoto[]
  index: number
  grid: ViewerGrid
  describe: (photo: LibraryPhoto) => PhotoInfo
  actions: ViewerAction[]
  /** Le bouton « Partager » (photos gardées). */
  share?: boolean
}

/** La visionneuse à l'écran : une photo touchée pendant qu'elle se ferme la remplace. */
let shown: ViewerMotion | null = null

/**
 * La visionneuse plein écran : glisser pour passer d'une photo à l'autre, pincer pour zoomer,
 * tirer vers le bas pour fermer, toucher pour ne voir que la photo. PhotoSwipe gère les gestes
 * de zoom et la file de photos ; `viewerMotion` les mouvements, `viewerChrome` l'habillage.
 */
export function openViewer({ photos, index, grid, describe, actions, share = false }: ViewerOptions): void {
  shown?.finish()
  const tileFor = (at: number) => {
    const photo = photos[at]
    return photo ? grid.tileFor(photo.id) : null
  }
  const pswp = new PhotoSwipe({
    index,
    dataSource: photos.map((photo) => ({
      src: photo.displayUrl,
      msrc: photo.thumbUrl,
      ...displaySize(photo.width, photo.height),
      alt: '',
    })),
    bgOpacity: 1,
    showHideAnimationType: 'none',
    closeOnVerticalDrag: false,
    loop: false,
    spacing: 0.06,
    preload: [1, 2],
    close: false,
    counter: false,
    zoom: false,
    arrowPrevTitle: 'Photo précédente',
    arrowNextTitle: 'Photo suivante',
    errorMsg: "La photo n'a pas pu être chargée.",
    mainClass: 'pswp-viewer',
  })

  // Chaque photo montre sa miniature en attendant : jamais de rectangle gris en glissant.
  pswp.addFilter('placeholderSrc', (_src, content) => content.data.msrc ?? false)

  const motion = attachMotion(pswp, { tileFor, onTarget: (at) => chrome.show(at) })
  const chrome = buildChrome({
    photos,
    describe,
    actions,
    share,
    onClose: () => pswp.close(),
    onLeave: motion.fadeAway,
  })
  pswp.on('afterInit', () => {
    pswp.element?.append(chrome.element)
    chrome.show(pswp.currIndex)
  })
  pswp.on('change', () => {
    chrome.show(pswp.currIndex)
    const photo = photos[pswp.currIndex]
    if (photo) grid.reveal(photo.id)
  })
  // Zoomé, on regarde la photo : l'habillage s'efface, et revient avec la photo entière.
  pswp.on('zoomPanUpdate', ({ slide }) => {
    pswp.element?.classList.toggle('is-zoomed', slide.currZoomLevel > slide.zoomLevels.initial * 1.05)
  })
  pswp.on('destroy', () => {
    chrome.destroy()
    if (shown === motion) shown = null
  })
  shown = motion
  pswp.init()
}
