import { useSyncExternalStore } from 'react'
import { DEFAULT_LOVE_GESTURE, LOVE_GESTURES, type LoveGesture } from './loveHold'

/** Le geste du « Waouh » (demande du 22/12), gardé sur cet appareil. */
const KEY = 'reserve:love-gesture'
const listeners = new Set<() => void>()

function read(): LoveGesture {
  try {
    const value = localStorage.getItem(KEY)
    return LOVE_GESTURES.find((gesture) => gesture.id === value)?.id ?? DEFAULT_LOVE_GESTURE
  } catch {
    return DEFAULT_LOVE_GESTURE
  }
}

let current = read()

export function setLoveGesture(id: LoveGesture) {
  current = id
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useLoveGesture() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_LOVE_GESTURE,
  )
}
