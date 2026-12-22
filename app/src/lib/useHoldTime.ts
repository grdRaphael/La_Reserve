import { useSyncExternalStore } from 'react'
import { DEFAULT_HOLD_TIME, HOLD_TIMES, type HoldTimeId } from './loveHold'

/** Le temps à tenir pour « Waouh » (demande du 22/12), gardé sur cet appareil. */
const KEY = 'reserve:love-hold'
const listeners = new Set<() => void>()

function read(): HoldTimeId {
  try {
    const value = localStorage.getItem(KEY)
    return HOLD_TIMES.find((time) => time.id === value)?.id ?? DEFAULT_HOLD_TIME
  } catch {
    return DEFAULT_HOLD_TIME
  }
}

let current = read()

export function setHoldTime(id: HoldTimeId) {
  current = id
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useHoldTime() {
  const id = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_HOLD_TIME,
  )
  return HOLD_TIMES.find((time) => time.id === id) ?? HOLD_TIMES[1]
}
