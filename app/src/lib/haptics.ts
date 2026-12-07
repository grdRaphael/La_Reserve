/**
 * La sensation des dents de la règle (retours du 07/12), de trois façons :
 * - la vibration : Android (API Vibration) à chaque graduation. Sur iPhone, Apple ne la donne
 *   qu'à un vrai toucher du doigt sur un interrupteur (iOS 26.5 et plus) : la bibliothèque
 *   ios-haptics en place un sous les boutons, et toucher le bord de la règle avance d'un cran ;
 * - un cliquetis très léger, comme une bague d'objectif (coupable dans « Ma roue › Photo ») ;
 * - un petit rebond du repère et du nom du cran (dans la règle elle-même).
 * https://github.com/flarum/framework/issues/4694
 */

/** Pas plus d'un clic toutes les 30 ms : au-delà, on les confond. */
const MIN_GAP_MS = 30

let last = 0
let audio: AudioContext | null = null

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } }

/**
 * À appeler au début d'un geste : le navigateur n'autorise le son qu'après un toucher.
 * « ambient » : le son respecte le mode silencieux de l'iPhone et ne coupe pas la musique.
 */
export function wakeSound() {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return
  try {
    const session = (navigator as AudioSessionNavigator).audioSession
    if (session) session.type = 'ambient'
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    audio = null
  }
}

/*
 * Le son se débloque au premier toucher, n'importe où dans l'app : Safari n'accepte de le
 * lancer qu'au lever du doigt (touchend, click), pas au moment où il se pose.
 */
if (typeof document !== 'undefined') {
  const unlock = () => {
    wakeSound()
    if (audio?.state === 'running') {
      for (const type of ['touchend', 'click', 'keydown']) document.removeEventListener(type, unlock, true)
    }
  }
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, unlock, true)
}

/** Un clic mécanique : un souffle de bruit de quelques millisecondes, filtré dans l'aigu. */
function click(strong: boolean) {
  if (audio?.state !== 'running') return
  const length = Math.floor(audio.sampleRate * 0.006)
  const buffer = audio.createBuffer(1, length, audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3
  const source = audio.createBufferSource()
  source.buffer = buffer
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = strong ? 2400 : 4200
  filter.Q.value = 1.2
  const gain = audio.createGain()
  gain.gain.value = strong ? 0.22 : 0.08
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start()
}

/** Une graduation qui passe (strong : un cran de la règle). */
export function tick({ strong = false, sound = true }: { strong?: boolean; sound?: boolean } = {}) {
  const now = performance.now()
  if (!strong && now - last < MIN_GAP_MS) return
  last = now
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(strong ? 12 : 4)
  if (sound) click(strong)
}
