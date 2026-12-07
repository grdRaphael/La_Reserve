import { useSyncExternalStore } from 'react'

/**
 * Les images des cartes qui flottent doucement (retours du 07/12), gardé sur cet appareil.
 * Allumé par défaut ; l'interrupteur est dans Réglages, au cas où le mouvement gêne.
 */
const KEY = 'reserve:floating-icons'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

let current = read()

export function setFloatingIcons(on: boolean) {
  current = on
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useFloatingIcons(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => true,
  )
}
