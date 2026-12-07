import { useSyncExternalStore } from 'react'
import { BALL_STYLES, type BallStyleId, DEFAULT_BALL_STYLE } from './wheelStyles'

/** La matière des bulles de la roue (retour du 07/12), gardée sur cet appareil. */
const KEY = 'reserve:ball-style'
const listeners = new Set<() => void>()

function read(): BallStyleId {
  try {
    const value = localStorage.getItem(KEY)
    return BALL_STYLES.find((style) => style.id === value)?.id ?? DEFAULT_BALL_STYLE
  } catch {
    return DEFAULT_BALL_STYLE
  }
}

let current = read()

export function setBallStyle(style: BallStyleId) {
  current = style
  try {
    localStorage.setItem(KEY, style)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useBallStyle(): BallStyleId {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_BALL_STYLE,
  )
}
