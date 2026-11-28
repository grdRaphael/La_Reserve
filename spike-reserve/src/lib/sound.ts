/**
 * Petits sons générés (aucun fichier à télécharger).
 * Sur iPhone, le son ne peut démarrer qu'après un premier tap : d'où unlockAudio().
 */
let ctx: AudioContext | null = null
let enabled = true

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ctx = new AC()
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

export function setSoundEnabled(value: boolean) {
  enabled = value
}

export function isSoundEnabled() {
  return enabled
}

/** « Pop » joyeux : choix d'une catégorie. Plus aigu quand on enchaîne. */
export function playPop(pitch = 1) {
  if (!ctx || !enabled) return
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(520 * pitch, t)
  osc.frequency.exponentialRampToValueAtTime(980 * pitch, t + 0.09)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.25, t + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.25)
}

/** « Fwoosh » doux : photo écartée. */
export function playWhoosh() {
  if (!ctx || !enabled) return
  const t = ctx.currentTime
  const length = Math.floor(ctx.sampleRate * 0.25)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(1800, t)
  filter.frequency.exponentialRampToValueAtTime(300, t + 0.25)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.18, t)
  src.connect(filter).connect(gain).connect(ctx.destination)
  src.start(t)
}

/** Petit accord pour le palier de 10. */
export function playFanfare() {
  if (!ctx || !enabled) return
  ;[1, 1.26, 1.5, 2].forEach((ratio, i) => {
    setTimeout(() => playPop(ratio), i * 90)
  })
}
