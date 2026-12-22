/**
 * Sentir un cran pendant qu'on glisse.
 *
 * - Android : l'API Vibration, avec un motif qui s'accélère.
 * - iPhone : Apple ignore les clics lancés par le code depuis iOS 26.5, mais Safari fait toujours
 *   vibrer un interrupteur quand le doigt lui-même en traverse le milieu (WebKit,
 *   CheckboxSwitch::updateIsSwitchVisuallyOnFromAbsoluteLocation). Un interrupteur invisible et
 *   très large est donc posé sous la photo ; pour donner un cran, on le décale afin que son
 *   milieu passe de l'autre côté du doigt. Safari vibre au mouvement suivant du doigt, même
 *   minuscule. Il lui faut 200 ms de contact avant de suivre le doigt : un geste vif ne vibre pas.
 */

import { RAMP, rampPattern } from './loveHold'

/** Bien plus large que l'écran : le doigt ne traverse le milieu que quand on le décide. */
const PAD_WIDTH = 4000
/** L'écart entre le doigt et le milieu de l'interrupteur, d'un côté ou de l'autre. */
const PAD_SHIFT = 700

function onIphone(): boolean {
  if (typeof navigator === 'undefined') return false
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function buzz(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern)
}

export class DragHaptics {
  private pad: HTMLInputElement | null = null
  private fingerX = 0
  private crossed = false
  /** Un cran attend le prochain mouvement du doigt : un second l'annulerait. */
  private waiting = false
  private timers: ReturnType<typeof setTimeout>[] = []

  /** À poser sur un calque sous la photo (ref React, avec son nettoyage). */
  attach = (host: HTMLElement | null) => {
    if (!host || !onIphone()) return
    const pad = document.createElement('input')
    pad.type = 'checkbox'
    pad.setAttribute('switch', '')
    pad.tabIndex = -1
    pad.className = 'haptic-pad-switch'
    pad.style.width = `${PAD_WIDTH}px`
    host.appendChild(pad)
    this.pad = pad
    this.place()
    return () => {
      this.stop()
      pad.remove()
      this.pad = null
    }
  }

  /** Le doigt se pose : l'interrupteur repart d'un côté connu. */
  down(clientX: number) {
    this.stop()
    this.fingerX = clientX
    this.crossed = false
    this.waiting = false
    if (this.pad) this.pad.checked = false
    this.place()
  }

  /** Le doigt a bougé : Safari a pu donner le cran en attente. */
  moved() {
    this.waiting = false
  }

  /** L'entrée dans la zone, puis les crans de plus en plus serrés. */
  startRamp(ms: number) {
    this.stop()
    buzz(rampPattern(ms))
    this.pulse()
    if (this.pad) this.timers = RAMP.map((share) => setTimeout(() => this.pulse(), ms * share))
  }

  stopRamp() {
    this.stop()
    buzz(0)
  }

  /** Un seul cran : lâcher maintenant décide. */
  notch() {
    buzz(16)
    this.pulse()
  }

  /** Le cœur est plein. */
  success() {
    this.stop()
    buzz([28, 45, 50])
    this.pulse()
  }

  /**
   * Le doigt se lève : l'interrupteur est coupé le temps que Safari traite ce lever, sinon il
   * y verrait un clic et vibrerait à chaque photo triée.
   */
  up() {
    this.stop()
    const pad = this.pad
    if (!pad) return
    pad.disabled = true
    setTimeout(() => {
      pad.disabled = false
    }, 0)
  }

  private pulse() {
    if (!this.pad || this.waiting) return
    this.crossed = !this.crossed
    this.waiting = true
    this.place()
  }

  private place() {
    if (!this.pad?.parentElement) return
    // Par « left » et non « transform » : les anciennes versions de Safari ignorent les transformations.
    const host = this.pad.parentElement.getBoundingClientRect().left
    const shift = this.crossed ? -PAD_SHIFT : PAD_SHIFT
    this.pad.style.left = `${this.fingerX - host - PAD_WIDTH / 2 + shift}px`
  }

  private stop() {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers = []
  }
}
