/**
 * Petits « clics » sous le doigt quand les dents de la bague passent (retour du 07/12).
 *
 * Android : l'API Vibration. iPhone : Apple ne donne pas de vibration aux pages web ; l'astuce
 * connue est de basculer un interrupteur caché (`<input type="checkbox" switch>`, qui vibre
 * depuis Safari 17.4). Elle marche jusqu'à iOS 26.4 ; depuis iOS 26.5, seul un vrai toucher
 * du doigt sur l'interrupteur vibre, plus un clic lancé par le code : sur ces versions, la
 * bague tourne sans vibrer (aucune erreur). Pour les boutons, voir `hapticTrigger`
 * (bibliothèque ios-haptics), qui place l'interrupteur sous le doigt.
 * https://github.com/flarum/framework/issues/4694
 */

/** Pas plus d'un clic toutes les 35 ms : au-delà, le téléphone les confond. */
const MIN_GAP_MS = 35

let last = 0
let label: HTMLLabelElement | null = null

function isIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function iosSwitch(): HTMLLabelElement {
  if (label) return label
  label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  Object.assign(label.style, {
    position: 'fixed',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    opacity: '0',
    pointerEvents: 'none',
  })
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  label.append(input)
  document.body.append(label)
  return label
}

/** Un clic léger, comme une dent de la bague qui passe. */
export function tick() {
  const now = performance.now()
  if (now - last < MIN_GAP_MS) return
  last = now
  if (typeof navigator === 'undefined') return
  if ('vibrate' in navigator) {
    navigator.vibrate(4)
    return
  }
  if (isIos()) iosSwitch().click()
}
