import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchPhotoBatch } from './api'
import { PhotoQueue } from './photoQueue'
import { browserPreload } from './preload'

/** La file des photos, partagée par l'écran : démarre au montage, renouvelle les liens au retour. */
export function usePhotoQueue() {
  const [queue] = useState(() => new PhotoQueue({ fetchBatch: fetchPhotoBatch, preload: browserPreload }))
  const state = useSyncExternalStore(queue.subscribe, queue.getState)

  useEffect(() => {
    void queue.start()
    // App rouverte après des heures en arrière-plan : on renouvelle les liens signés.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void queue.renewIfStale()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [queue])

  return { queue, state }
}
