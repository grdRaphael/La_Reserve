import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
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
/** Le moins d'air entre les blocs (px) : Apple conseille environ 12 autour d'un élément à fond. */
const AIR = 16
/** L'air déjà là entre le bas du paquet et les cartes (px, voir --gap dans styles.css). */
const ABOVE_HAND = 12

/**
 * Photo gardée sans tag (demandes du 22/12) : la bulle de Sileo prend la place des compteurs, qui
 * s'effacent le temps du message (styles.css) ; la barre du haut ne bouge pas. Plus haute qu'eux,
 * elle pousse la photo et la règle vers le bas, pour garder le même écart partout : barre et bulle,
 * bulle et photo, règle et cartes. Si la place manque, la photo se fait un peu plus petite. Une
 * autre photo sans tag met à jour la même bulle.
 */
export default function UntaggedToast({
  photo,
  onTag,
  onClose,
}: {
  /** Rien à dire : pas de photo. */
  photo: PhotoCard | null
  /** `from` : la vignette de la bulle, d'où la photo repart. */
  onTag: (from: DOMRect | null) => void
  onClose: () => void
}) {
  const [spot, setSpot] = useState({ top: 0, middle: 0 })
  const root = useRef<HTMLDivElement>(null)
  const live = useRef({ onTag, onClose })
  live.current = { onTag, onClose }

  // Leur place dépend de la forme de la photo : à mesurer de nouveau pour chacune.
  // biome-ignore lint/correctness/useExhaustiveDependencies: voir ci-dessus
  useLayoutEffect(() => {
    const measure = () => {
      const bar = document.querySelector('.sort-top > *')?.getBoundingClientRect()
      const deck = document.querySelector('.sort-deck')?.getBoundingClientRect()
      const card = document.querySelector<HTMLElement>('.sort-card.on-top')
      if (!bar || !deck || !card) return
      // Dans la mise en page, sans les déplacements en cours. Sous la photo : la règle et son air.
      const cardTop = deck.top + card.offsetTop
      const height = card.offsetHeight
      const dial = Number.parseFloat(getComputedStyle(card).getPropertyValue('--dial-body')) || 0
      const free = deck.bottom + ABOVE_HAND - bar.bottom - BUBBLE - height - dial
      const gap = Math.max(AIR, free / 3)
      const missing = Math.max(0, 3 * gap - free)
      const top = bar.bottom + gap
      const down = top + BUBBLE + gap - cardTop
      const page = document.documentElement.style
      page.setProperty('--toast-photo-top', `${down}px`)
      page.setProperty('--toast-photo-middle', `${down - missing / 2}px`)
      page.setProperty('--toast-photo-bottom', `${down - missing}px`)
      page.setProperty('--toast-photo-side', `${((missing / height) * card.offsetWidth) / 2}px`)
      page.setProperty('--toast-shrink', String(1 - missing / height))
      setSpot({ top: top - MARGIN, middle: deck.left + deck.width / 2 })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [photo])

  const tag = useCallback(() => {
    if (!shown) return
    const thumb = root.current?.querySelector<HTMLElement>('.toast-thumb')
    const from = thumb?.getBoundingClientRect() ?? null
    // C'est elle qui s'envole : elle ne reste pas dans la bulle.
    if (thumb) thumb.style.visibility = 'hidden'
    hide()
    vibrate()
    live.current.onTag(from)
  }, [])

  /*
   * Au doigt, on n'attend pas le clic : si le pouce glisse de quelques pixels, l'iPhone grise le
   * bouton et n'envoie jamais de clic (retour du 22/12). La souris et le clavier passent par lui.
   */
  useEffect(() => {
    const element = root.current
    if (!element) return
    const lift = (event: TouchEvent) => {
      const button = event.target instanceof Element && event.target.closest('[data-sileo-button]')
      const touch = event.changedTouches[0]
      if (!button || !touch) return
      event.preventDefault()
      const box = button.getBoundingClientRect()
      const slack = 24
      if (
        touch.clientX > box.left - slack &&
        touch.clientX < box.right + slack &&
        touch.clientY > box.top - slack &&
        touch.clientY < box.bottom + slack
      )
        tag()
    }
    element.addEventListener('touchend', lift, { passive: false })
    return () => element.removeEventListener('touchend', lift)
  }, [tag])

  useEffect(() => {
    if (!photo) return
    show(photo, tag)
    const timer = setTimeout(() => live.current.onClose(), STAY)
    return () => clearTimeout(timer)
  }, [photo, tag])

  useEffect(() => {
    if (!photo) hide()
  }, [photo])
  useEffect(() => hide, [])

  return createPortal(
    <div ref={root} style={{ '--toast-middle': `${spot.middle}px` } as CSSProperties}>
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
    // Elle ne se replie qu'en partant : une seule sortie, animée (styles.css).
    autopilot: { expand: 150, collapse: STAY },
    button: { title: 'Taguer', onClick },
  }
  sileo.action(options)
}

function hide() {
  if (shown) sileo.dismiss(shown.id)
  shown = null
}
