import type { EventsResponse, SortEvent } from '../../shared/api'
import { postEvents } from './api'
import { Outbox } from './outbox'
import type { Gesture } from './sortFlow'

type ResponseListener = (response: EventsResponse) => void
const responseListeners = new Set<ResponseListener>()

/** Écoute les réponses du serveur (paliers franchis, tokens) : ticket n°28. */
export function onServerResponse(listener: ResponseListener): () => void {
  responseListeners.add(listener)
  return () => responseListeners.delete(listener)
}

/** Une seule boîte d'envoi pour toute l'app, relue au lancement. */
export const outbox = new Outbox({
  send: postEvents,
  storage: window.localStorage,
  onResponse: (response) => {
    for (const listener of responseListeners) listener(response)
  },
})

// Dès que la connexion revient, ou que l'app repasse au premier plan, on envoie ce qui attend.
window.addEventListener('online', () => void outbox.flush())
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void outbox.flush()
})
void outbox.flush()

/** Enregistre un geste du tri : identifiant unique et heure du geste ajoutés ici. */
export function record(gesture: Gesture): void {
  outbox.add({ ...gesture, id: crypto.randomUUID(), createdAt: Date.now() } as SortEvent)
}
