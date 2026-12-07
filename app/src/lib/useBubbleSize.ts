import { useSyncExternalStore } from 'react'
import { BUBBLE_SIZES, type BubbleSizeId, DEFAULT_BUBBLE_SIZE } from './wheelStyles'

/** La taille des bulles de la roue (retour du 07/12), gardée sur cet appareil. */
const KEY = 'reserve:bubble-size'
const listeners = new Set<() => void>()

function read(): BubbleSizeId {
  try {
    const value = localStorage.getItem(KEY)
    return BUBBLE_SIZES.find((size) => size.id === value)?.id ?? DEFAULT_BUBBLE_SIZE
  } catch {
    return DEFAULT_BUBBLE_SIZE
  }
}

let current = read()

export function setBubbleSize(size: BubbleSizeId) {
  current = size
  try {
    localStorage.setItem(KEY, size)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useBubbleSize() {
  const id = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_BUBBLE_SIZE,
  )
  return BUBBLE_SIZES.find((size) => size.id === id) ?? BUBBLE_SIZES[0]
}
