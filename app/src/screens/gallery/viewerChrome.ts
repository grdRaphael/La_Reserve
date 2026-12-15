import type { LibraryPhoto } from '../../../shared/api'
import { preparePhoto, sharePhoto } from '../../lib/sharePhoto'

export type ViewerIcon = 'back' | 'share' | 'resort' | 'reject' | 'restore' | 'star'

export type ViewerAction = {
  label: string
  icon: ViewerIcon
  danger?: boolean
  run: (photo: LibraryPhoto) => void
}

/** Une étiquette de la photo ; `open` mène à toutes les photos qui la portent. */
export type ViewerChip = { label: string; color?: string; icon?: ViewerIcon; open?: () => void }

export type PhotoInfo = { title: string; date: string; chips: ViewerChip[] }

/** Mêmes traits que les icônes de l'app : fins, arrondis, à la couleur du texte. */
const PATHS: Record<ViewerIcon, string> = {
  back: 'M15 6l-6 6 6 6',
  share:
    'M12 15V3.5M7.5 7.5 12 3l4.5 4.5M7 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1',
  resort: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5',
  reject: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM6.2 6.2l11.6 11.6',
  restore: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5',
  star: 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
}

const SVG = 'http://www.w3.org/2000/svg'

function icon(name: ViewerIcon, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  for (const [key, value] of Object.entries({
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: name === 'star' ? 'currentColor' : 'none',
    stroke: 'currentColor',
    'stroke-width': 1.9,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(key, String(value))
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', PATHS[name])
  svg.append(path)
  return svg
}

/** Sans HTML brut : les noms de tags et de sorties viennent de la base. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function button(className: string, run: () => void): HTMLButtonElement {
  const node = el('button', className)
  node.type = 'button'
  node.addEventListener('click', run)
  return node
}

/**
 * L'habillage de la visionneuse (retour du 15/12 : « cette interface fait un peu cheap »), sur le
 * modèle de l'app Photos d'iOS 26 : retour en haut à gauche, sortie et date au centre, et en bas
 * une barre de verre flottante. Les étiquettes tiennent sur une ligne et mènent à leurs photos.
 */
export function buildChrome({
  photos,
  describe,
  actions,
  share,
  onClose,
  onLeave,
}: {
  photos: LibraryPhoto[]
  describe: (photo: LibraryPhoto) => PhotoInfo
  actions: ViewerAction[]
  share: boolean
  onClose: () => void
  /** Fermer en fondu, avant de faire autre chose de la photo. */
  onLeave: () => void
}): { element: HTMLElement; show: (index: number) => void; destroy: () => void } {
  let current = -1
  let soon: ReturnType<typeof setTimeout> | undefined
  const photo = () => photos[current]

  const root = el('div', 'viewer-chrome')
  const top = el('header', 'viewer-top')
  const back = button('viewer-round', onClose)
  back.setAttribute('aria-label', 'Revenir à la grille')
  back.append(icon('back', 24))
  const heading = el('div', 'viewer-heading')
  const title = el('strong', 'viewer-title')
  const date = el('span', 'viewer-date')
  heading.append(title, date)
  top.append(back, heading, el('span', 'viewer-balance'))

  const bottom = el('footer', 'viewer-bottom')
  const chips = el('div', 'viewer-chips')
  // Au pavé tactile, PhotoSwipe prendrait le défilement pour lui.
  chips.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true })
  const bar = el('div', 'viewer-bar')
  bottom.append(chips, bar)
  root.append(top, bottom)

  let resetShare: (() => void) | undefined
  if (share) {
    const label = el('span', 'viewer-label', 'Partager')
    const send = button('viewer-action', async () => {
      const target = photo()
      if (!target || send.disabled) return
      send.disabled = true
      label.textContent = 'Un instant…'
      let next = 'Partager'
      try {
        if ((await sharePhoto(target)) === 'retry') next = 'Touche encore'
      } catch {
        next = 'Réessayer'
      }
      send.disabled = false
      label.textContent = photo() === target ? next : 'Partager'
    })
    send.append(icon('share', 23), label)
    bar.append(send)
    resetShare = () => {
      if (!send.disabled) label.textContent = 'Partager'
    }
  }
  for (const action of actions) {
    const node = button(`viewer-action ${action.danger ? 'is-danger' : ''}`, () => {
      const target = photo()
      if (!target) return
      onLeave()
      action.run(target)
    })
    node.append(icon(action.icon, 23), el('span', 'viewer-label', action.label))
    bar.append(node)
  }

  const chipNode = (chip: ViewerChip) => {
    const { open } = chip
    const node = open
      ? button('viewer-chip', () => {
          onLeave()
          open()
        })
      : el('span', 'viewer-chip is-plain')
    if (open) node.setAttribute('aria-label', `Voir les photos « ${chip.label} »`)
    if (chip.color) {
      const dot = el('span', 'viewer-dot')
      dot.style.background = chip.color
      node.append(dot)
    }
    if (chip.icon) node.append(icon(chip.icon, 13))
    node.append(document.createTextNode(chip.label))
    return node
  }

  const show = (index: number) => {
    const next = photos[index]
    if (!next || index === current) return
    const first = current === -1
    current = index
    const info = describe(next)
    title.textContent = info.title || 'Photo'
    date.textContent = [info.date, photos.length > 1 ? `${index + 1} sur ${photos.length}` : '']
      .filter(Boolean)
      .join(' · ')
    chips.replaceChildren(...info.chips.map(chipNode))
    chips.scrollLeft = 0
    resetShare?.()
    if (!first) chips.animate({ opacity: [0, 1] }, { duration: 180, easing: 'ease-out' })
    // Prête avant le tap, mais seulement si on s'arrête sur la photo.
    clearTimeout(soon)
    if (share) soon = setTimeout(() => void preparePhoto(next).catch(() => undefined), 500)
  }

  return { element: root, show, destroy: () => clearTimeout(soon) }
}
