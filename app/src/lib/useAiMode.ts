import { useSyncExternalStore } from 'react'

/**
 * Ce que l'IA fait de ses suggestions (ticket n°43), choisi dans « Ma roue » et gardé sur cet appareil :
 * - shiny : la carte du sujet deviné brille dans la main, avec un petit ✨ (on garde la main) ;
 * - auto : l'autocollant du sujet deviné se pose tout seul quand l'IA est sûre d'elle ;
 * - off : pas d'IA, on trie à la main.
 */
export type AiMode = 'shiny' | 'auto' | 'off'
export const AI_MODES: readonly AiMode[] = ['shiny', 'auto', 'off']
export const DEFAULT_AI_MODE: AiMode = 'shiny'

const KEY = 'reserve:ai-mode'
const listeners = new Set<() => void>()

export function isAiMode(value: unknown): value is AiMode {
  return typeof value === 'string' && (AI_MODES as readonly string[]).includes(value)
}

function read(): AiMode {
  try {
    const value = localStorage.getItem(KEY)
    return isAiMode(value) ? value : DEFAULT_AI_MODE
  } catch {
    return DEFAULT_AI_MODE
  }
}

let current = read()

export function setAiMode(mode: AiMode) {
  current = mode
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useAiMode(): AiMode {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_AI_MODE,
  )
}
