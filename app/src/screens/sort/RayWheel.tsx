import { useEffect, useRef } from 'react'
import { shortLabel, type WheelItem, type WheelSource, wheelEmoji, wheelLabel } from '../../lib/wheel'
import { type RayNode, rayTree } from '../../lib/wheelStyles'
import { fluentizeElement } from '../../ui/Emoji'

/** Ce qui doit entrer dans la roue (son shadow DOM ne voit pas styles.css). */
const SHADOW_CSS = `
  img.emoji-3d { width: 1.25em; height: 1.25em; object-fit: contain; vertical-align: -0.25em; }
  .ray-menu-bubble-icon { font-size: 26px; line-height: 1; }
  .ray-menu-label { display: inline-flex; align-items: center; gap: 4px; }
  .ray-menu-label .ray-menu-bubble-icon { font-size: 18px; line-height: 1; }
  .ray-menu-key-hint { display: none; }
  .ray-menu-label { padding: 4px 8px; font-size: 11px; }
  .ray-menu-label > span:not([class]) {
    max-width: 78px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
`

/** L'élément <ray-menu> (Web Component de la bibliothèque ray-menu, licence MIT). */
type RayMenuElement = HTMLElement & {
  items: RayNode[]
  open: (x: number, y: number) => void
  close: () => void
}

/**
 * La roue de la bibliothèque ray-menu (styles « Parts de tarte » et « Bulles givrées »,
 * retour du 06/12). Elle gère elle-même les sous-dossiers : toucher un dossier ouvre ses
 * cases autour ; on remonte en touchant le centre. Les icônes passent en Fluent 3D.
 */
export function RayWheel({
  source,
  client,
  variant,
  onPick,
  onClose,
}: {
  source: WheelSource
  /** Là où on a touché la photo, en px dans l'écran. */
  client: { x: number; y: number }
  variant: 'slice' | 'bubble'
  onPick: (item: WheelItem) => void
  onClose: () => void
}) {
  const latest = useRef({ source, client, variant, onPick, onClose })
  latest.current = { source, client, variant, onPick, onClose }

  // La roue se construit une fois, à l'ouverture (elle vit dans le <body>, hors de React).
  useEffect(() => {
    let element: RayMenuElement | null = null
    let observer: MutationObserver | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let cancelled = false
    let unaim: (() => void) | null = null
    const { source, client, variant } = latest.current
    const tree = rayTree(source, (item) => shortLabel(wheelLabel(item)), wheelEmoji)

    void import('ray-menu').then(() => {
      if (cancelled) return
      const menu = document.createElement('ray-menu') as RayMenuElement
      element = menu
      menu.className = `ray-wheel ${variant}`
      menu.setAttribute('variant', variant)
      menu.setAttribute('radius', variant === 'bubble' ? '130' : '118')
      menu.setAttribute('inner-radius', variant === 'bubble' ? '36' : '40')
      menu.setAttribute('center-deadzone', '26')
      menu.setAttribute('edge-behavior', 'shift')
      menu.setAttribute('scroll-behavior', 'none')
      // Les bulles font tout le tour : en demi-cercle, ray-menu les serre et elles se chevauchent.
      if (variant === 'bubble') menu.setAttribute('frosted', 'menu')
      menu.items = tree.nodes
      menu.addEventListener('ray-select', (event) => {
        const id = (event as CustomEvent<{ id: string }>).detail?.id
        const item = id ? tree.byId.get(id) : undefined
        if (item) latest.current.onPick(item)
      })
      menu.addEventListener('ray-close', () => latest.current.onClose())
      document.body.appendChild(menu)

      // Les icônes sont du texte dans la roue : on les remplace par les icônes 3D. En parts,
      // ray-menu n'en montre pas : on les ajoute devant chaque nom.
      const root = menu.shadowRoot
      if (root) {
        const style = document.createElement('style')
        style.textContent = SHADOW_CSS
        root.append(style)
        const swap = () => {
          if (variant === 'slice') {
            for (const label of root.querySelectorAll<HTMLElement>('.ray-menu-label:not([data-iconed])')) {
              label.dataset.iconed = ''
              const text = [...label.querySelectorAll('span')].find((span) => !span.className)
              const emoji = text && tree.iconOf.get(text.textContent ?? '')
              if (!text || !emoji) continue
              const icon = document.createElement('span')
              icon.className = 'ray-menu-bubble-icon'
              icon.textContent = emoji
              text.before(icon)
            }
          }
          for (const icon of root.querySelectorAll<HTMLElement>('.ray-menu-bubble-icon'))
            fluentizeElement(icon)
        }
        observer = new MutationObserver(swap)
        observer.observe(root, { childList: true, subtree: true })
      }
      // ray-menu choisit la case survolée au dernier mouvement du pointeur : un toucher sans
      // glisser ne survole rien, et la roue se fermait. On lui signale le point touché avant
      // qu'il ne le traite. Au doigt, il réagit au lever puis au « clic » qui suit : on ne
      // garde que le lever (sinon le clic choisit aussitôt une case du sous-menu ouvert).
      let touchedAt = 0
      const aim = (event: PointerEvent | MouseEvent) => {
        if (event.type === 'pointermove') return
        if (event.type === 'click' && performance.now() - touchedAt < 700) {
          event.stopImmediatePropagation()
          event.preventDefault()
          return
        }
        if (event.type === 'pointerup' && (event as PointerEvent).pointerType === 'touch')
          touchedAt = performance.now()
        window.dispatchEvent(
          new PointerEvent('pointermove', { clientX: event.clientX, clientY: event.clientY }),
        )
      }
      for (const type of ['pointerdown', 'pointerup', 'click'] as const)
        window.addEventListener(type, aim, true)
      unaim = () => {
        for (const type of ['pointerdown', 'pointerup', 'click'] as const)
          window.removeEventListener(type, aim, true)
      }
      // Après le « clic » qui suit le toucher : sinon la roue le prendrait pour un clic à côté.
      // En parts, chaque sous-dossier ajoute un anneau autour : on centre la roue sur la
      // largeur de l'écran pour qu'ils tiennent.
      const x = variant === 'slice' ? window.innerWidth / 2 : client.x
      timer = setTimeout(() => menu.open(x, client.y), 80)
    })

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      observer?.disconnect()
      unaim?.()
      element?.remove()
    }
  }, [])

  return null
}
