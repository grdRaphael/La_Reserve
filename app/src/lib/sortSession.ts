import type { SortEvent } from '../../shared/api'
import { postEvents } from './api'
import { Outbox } from './outbox'
import type { Gesture } from './sortFlow'

/** Une seule boîte d'envoi pour toute l'app, relue au lancement. */
export const outbox = new Outbox({ send: postEvents, storage: window.localStorage })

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
