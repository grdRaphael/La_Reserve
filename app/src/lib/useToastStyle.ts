import { useSyncExternalStore } from 'react'

/** Le message « Gardée sans tag » (demande du 22/12) : la bulle de Sileo ou le toast de Sonner. */
export type ToastStyle = 'sileo' | 'sonner'

const KEY = 'reserve:toast-style'
const listeners = new Set<() => void>()

function read(): ToastStyle {
  try {
    return localStorage.getItem(KEY) === 'sonner' ? 'sonner' : 'sileo'
  } catch {
    return 'sileo'
  }
}

let current = read()

export function setToastStyle(style: ToastStyle) {
  current = style
  try {
    localStorage.setItem(KEY, style)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useToastStyle() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => 'sileo' as const,
  )
}
