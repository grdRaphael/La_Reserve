/** Mesures du spike : temps d'affichage, préchargement, fluidité, latence de l'API. */

export interface Stats {
  shown: number
  displayMs: { last: number | null; median: number | null; p95: number | null; max: number | null }
  preloadHitRate: number | null
  apiMs: { last: number | null; median: number | null }
  worstFrameMs: { last: number | null; median: number | null; max: number | null }
  fpsNow: number
}

const displayTimes: number[] = []
const apiTimes: number[] = []
const worstFrames: number[] = []
let preloadHits = 0
let preloadTotal = 0

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return Math.round(sorted[idx])
}

export function recordDisplay(ms: number, wasPreloaded: boolean) {
  displayTimes.push(ms)
  preloadTotal += 1
  if (wasPreloaded) preloadHits += 1
}

export function recordApi(ms: number) {
  apiTimes.push(ms)
}

// --- Fluidité : on mesure la pire image (frame) dans les 800 ms qui suivent chaque action.
let frameTimes: number[] = []
let watchUntil = 0
let worstInWindow = 0

function loop(now: number) {
  const prev = frameTimes.length ? frameTimes[frameTimes.length - 1] : now
  const delta = now - prev
  frameTimes.push(now)
  while (frameTimes.length && now - frameTimes[0] > 1000) frameTimes.shift()

  if (watchUntil > 0) {
    if (now <= watchUntil) {
      worstInWindow = Math.max(worstInWindow, delta)
    } else {
      worstFrames.push(Math.round(worstInWindow))
      watchUntil = 0
      worstInWindow = 0
    }
  }
  requestAnimationFrame(loop)
}

let started = false
export function startFrameMonitor() {
  if (started) return
  started = true
  requestAnimationFrame(loop)
}

/** À appeler au moment d'une action (tap, swipe) : surveille la fluidité qui suit. */
export function watchTransition() {
  watchUntil = performance.now() + 800
  worstInWindow = 0
}

export function getStats(): Stats {
  return {
    shown: displayTimes.length,
    displayMs: {
      last: displayTimes.length ? Math.round(displayTimes[displayTimes.length - 1]) : null,
      median: percentile(displayTimes, 50),
      p95: percentile(displayTimes, 95),
      max: displayTimes.length ? Math.round(Math.max(...displayTimes)) : null,
    },
    preloadHitRate: preloadTotal ? Math.round((preloadHits / preloadTotal) * 100) : null,
    apiMs: {
      last: apiTimes.length ? Math.round(apiTimes[apiTimes.length - 1]) : null,
      median: percentile(apiTimes, 50),
    },
    worstFrameMs: {
      last: worstFrames.length ? worstFrames[worstFrames.length - 1] : null,
      median: percentile(worstFrames, 50),
      max: worstFrames.length ? Math.max(...worstFrames) : null,
    },
    fpsNow: frameTimes.length,
  }
}

/** Rapport à copier-coller dans le ticket Notion. */
export function buildReport(): string {
  const nav = navigator as Navigator & { connection?: { effectiveType?: string } }
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return JSON.stringify(
    {
      date: new Date().toISOString(),
      appareil: navigator.userAgent,
      ecran: `${window.screen.width}x${window.screen.height} @${window.devicePixelRatio}x`,
      installeeSurEcranAccueil: standalone,
      reseau: nav.connection?.effectiveType ?? 'inconnu',
      ...getStats(),
      displayTimesMs: displayTimes.map(Math.round),
    },
    null,
    2,
  )
}
