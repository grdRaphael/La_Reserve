/**
 * Petits sons générés (aucun fichier à télécharger), repris du spike.
 * Sur iPhone, le son ne peut démarrer qu'après un premier tap : d'où unlockAudio().
 * Le réglage du son (couper, volume) viendra avec le ticket n°46.
 */
let context: AudioContext | null = null

export function unlockAudio() {
  if (!context) {
    const AudioContextClass =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    context = new AudioContextClass()
  }
  if (context.state === 'suspended') void context.resume()
}

/** « Pop » joyeux : une catégorie choisie. `pitch` monte le son (pour varier). */
export function playPop(pitch = 1) {
  if (!context) return
  const t = context.currentTime
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(520 * pitch, t)
  oscillator.frequency.exponentialRampToValueAtTime(980 * pitch, t + 0.09)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.25, t + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start(t)
  oscillator.stop(t + 0.25)
}

/** « Fwoosh » doux : photo écartée. */
export function playWhoosh() {
  if (!context) return
  const t = context.currentTime
  const length = Math.floor(context.sampleRate * 0.25)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
  const source = context.createBufferSource()
  source.buffer = buffer
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(1800, t)
  filter.frequency.exponentialRampToValueAtTime(300, t + 0.25)
  const gain = context.createGain()
  gain.gain.setValueAtTime(0.18, t)
  source.connect(filter).connect(gain).connect(context.destination)
  source.start(t)
}

/** Petite vibration là où elle existe (Android). L'iPhone ne la permet pas aux apps web. */
export function vibrate(ms = 12) {
  if ('vibrate' in navigator) navigator.vibrate(ms)
}

/** Petite fanfare montante : un palier atteint. */
export function playFanfare() {
  if (!context) return
  ;[1, 1.26, 1.5, 2].forEach((ratio, index) => {
    setTimeout(() => playPop(ratio), index * 90)
  })
}
