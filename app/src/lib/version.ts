import { useSyncExternalStore } from 'react'

/** Le numéro de version (demande du 07/12), posé à la construction ; vide en production. */
declare const __VERSION__: string
export const VERSION = typeof __VERSION__ === 'undefined' ? '' : __VERSION__

/**
 * Une version plus récente est-elle prête ? À l'ouverture, l'app montre celle gardée sur le
 * téléphone et télécharge la nouvelle derrière : il faut recharger pour la voir. En production
 * aussi, même si le numéro y est caché.
 */
let fresh = false
const listeners = new Set<() => void>()

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const worker = navigator.serviceWorker
  // À la toute première visite, le changement n'est pas une mise à jour.
  let known = worker.controller !== null
  worker.addEventListener('controllerchange', () => {
    fresh = known
    known = true
    for (const tell of listeners) tell()
  })
  // L'app posée sur l'écran d'accueil ne se recharge pas : on vérifie à chaque retour dessus.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return
    const registration = await worker.getRegistration()
    await registration?.update().catch(() => undefined)
  })
}

export function useFreshVersion(): boolean {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell)
      return () => listeners.delete(tell)
    },
    () => fresh,
  )
}
