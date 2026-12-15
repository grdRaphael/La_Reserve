import PhotoSwipeLightbox from 'photoswipe/lightbox'
import 'photoswipe/style.css'
import type { LibraryPhoto } from '../../../shared/api'
import { displaySize } from '../../lib/library'
import { preparePhoto, sharePhoto } from '../../lib/sharePhoto'

export type ViewerAction = {
  label: string
  tone: 'light' | 'soft' | 'danger'
  run: (photo: LibraryPhoto) => void
}

export type ViewerOptions = {
  photos: LibraryPhoto[]
  index: number
  /** La vignette de la grille, pour que la photo s'ouvre en grandissant depuis elle. */
  thumbFor: (photoId: string) => HTMLElement | null
  /** Titre et lignes d'infos de la photo, et ses tags (texte et couleur). */
  describe: (photo: LibraryPhoto) => {
    title: string
    lines: string[]
    tags: { label: string; color: string }[]
  }
  actions: ViewerAction[]
  /** Le bouton « Partager » (photos gardées). */
  share?: boolean
}

/**
 * La visionneuse plein écran (PhotoSwipe) : glisser pour passer d'une photo à l'autre, pincer
 * pour zoomer, glisser vers le bas pour fermer. En bas, les infos du tri et les actions.
 */
export function openViewer({ photos, index, thumbFor, describe, actions, share }: ViewerOptions): void {
  const lightbox = new PhotoSwipeLightbox({
    dataSource: photos.map((photo) => ({
      src: photo.displayUrl,
      msrc: photo.thumbUrl,
      ...displaySize(photo.width, photo.height),
      alt: '',
    })),
    pswpModule: () => import('photoswipe'),
    bgOpacity: 1,
    showHideAnimationType: 'zoom',
    padding: { top: 64, bottom: 196, left: 0, right: 0 },
    counter: false,
    zoom: false,
    closeTitle: 'Fermer',
    arrowPrevTitle: 'Photo précédente',
    arrowNextTitle: 'Photo suivante',
    errorMsg: "La photo n'a pas pu être chargée.",
    mainClass: 'pswp-reserve',
  })

  lightbox.addFilter('thumbEl', (thumbEl, _data, i) => {
    const photo = photos[i]
    return ((photo && thumbFor(photo.id)) || thumbEl) as HTMLElement
  })

  lightbox.on('uiRegister', () => {
    const pswp = lightbox.pswp
    if (!pswp) return
    pswp.ui?.registerElement({
      name: 'reserve-info',
      appendTo: 'root',
      onInit: (el) => {
        let soon: ReturnType<typeof setTimeout> | undefined
        const render = () => {
          const photo = photos[pswp.currIndex]
          if (!photo) return
          renderInfo(el, photo, describe, actions, () => pswp.close(), share)
          // Prête avant le tap, mais seulement si on s'arrête sur la photo.
          clearTimeout(soon)
          if (share) soon = setTimeout(() => void preparePhoto(photo).catch(() => undefined), 400)
        }
        render()
        pswp.on('change', render)
        pswp.on('destroy', () => clearTimeout(soon))
      },
    })
  })
  lightbox.on('destroy', () => setTimeout(() => lightbox.destroy(), 0))

  lightbox.init()
  void lightbox.loadAndOpen(index)
}

/** Le panneau d'infos, construit sans HTML brut (les noms de tags viennent de la base). */
function renderInfo(
  root: HTMLElement,
  photo: LibraryPhoto,
  describe: ViewerOptions['describe'],
  actions: ViewerAction[],
  close: () => void,
  share = false,
): void {
  const info = describe(photo)
  const el = (tag: string, className: string, text?: string) => {
    const node = document.createElement(tag)
    node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }
  root.replaceChildren()
  root.append(el('p', 'pswp-info-title', info.title))
  if (info.lines.length > 0) root.append(el('p', 'pswp-info-lines', info.lines.join(' · ')))
  if (info.tags.length > 0) {
    const tags = el('div', 'pswp-info-tags')
    for (const tag of info.tags) {
      const chip = el('span', 'pswp-info-tag')
      const dot = el('span', 'pswp-info-dot')
      dot.style.background = tag.color
      chip.append(dot, document.createTextNode(tag.label))
      tags.append(chip)
    }
    root.append(tags)
  }
  if (actions.length > 0 || share) {
    const row = el('div', 'pswp-info-actions')
    if (share) row.append(shareButton(photo))
    for (const action of actions) {
      const button = el('button', `pswp-info-action is-${action.tone}`, action.label) as HTMLButtonElement
      button.type = 'button'
      button.addEventListener('click', () => {
        close()
        action.run(photo)
      })
      row.append(button)
    }
    root.append(row)
  }
}

/** « Partager » garde la photo ouverte : on y revient après Instagram. */
function shareButton(photo: LibraryPhoto): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'pswp-info-action is-light'
  button.textContent = 'Partager'
  button.addEventListener('click', async () => {
    if (button.disabled) return
    button.disabled = true
    button.textContent = 'Un instant…'
    let label = 'Partager'
    try {
      if ((await sharePhoto(photo)) === 'retry') label = 'Touche encore'
    } catch {
      label = 'Réessayer'
    }
    button.disabled = false
    button.textContent = label
  })
  return button
}
