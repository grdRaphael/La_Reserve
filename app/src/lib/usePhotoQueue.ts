import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchPhotoBatch } from './api'
import { PhotoQueue } from './photoQueue'
import { browserPreload } from './preload'
import { onServerResponse, outbox } from './sortSession'

/** La file des photos, partagée par l'écran : démarre au montage, renouvelle les liens au retour. */
export function usePhotoQueue() {
  const [queue] = useState(
    () =>
      new PhotoQueue({
        fetchBatch: fetchPhotoBatch,
        preload: browserPreload,
        // Une photo triée dont le geste n'est pas encore confirmé ne doit pas revenir.
        treated: outbox.treatedPhotos,
        pendingCount: outbox.pendingCount,
      }),
  )
  const state = useSyncExternalStore(queue.subscribe, queue.getState)

  useEffect(() => {
    void queue.start()
    // App rouverte après des heures en arrière-plan : on renouvelle les liens signés.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void queue.renewIfStale()
      void queue.sync()
    }
    // Connexion revenue, ou gestes confirmés : la file reprend là où elle s'était arrêtée.
    const onOnline = () => void queue.sync()
    const stopListening = onServerResponse(() => void queue.sync())
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      stopListening()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [queue])

  return { queue, state }
}
