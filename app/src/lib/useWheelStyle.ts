import { useSyncExternalStore } from 'react'
import { DEFAULT_WHEEL_STYLE, isWheelStyle, type WheelStyleId } from './wheelStyles'

/** Le style de roue choisi dans « Ma roue », gardé sur cet appareil. */
const KEY = 'reserve:wheel-style'
const listeners = new Set<() => void>()

function read(): WheelStyleId {
  try {
    const value = localStorage.getItem(KEY)
    return isWheelStyle(value) ? value : DEFAULT_WHEEL_STYLE
  } catch {
    return DEFAULT_WHEEL_STYLE
  }
}

let current = read()

export function setWheelStyle(style: WheelStyleId) {
  current = style
  try {
    localStorage.setItem(KEY, style)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useWheelStyle(): WheelStyleId {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_WHEEL_STYLE,
  )
}
