import { deleteTag, updateTag } from './api'

/** Le temps de toucher « Annuler » avant que le tag soit vraiment supprimé. */
export const TRASH_DELAY = 6000

type Doomed = { id: string; isCustom?: boolean }

const waiting = new Map<string, { tag: Doomed; timer: ReturnType<typeof setTimeout> }>()

async function remove({ id, isCustom }: Doomed) {
  waiting.delete(id)
  try {
    // Un tag fourni avec l'app reviendrait au prochain import : on le masque.
    if (isCustom) await deleteTag(id)
    else await updateTag(id, { hidden: true })
  } catch {
    // hors ligne : le tag reviendra au prochain lancement
  }
}

/** Ce tag est-il en train d'être supprimé ? (le serveur le connaît encore) */
export function isTrashed(id: string): boolean {
  return waiting.has(id)
}

/**
 * Supprime un tag sans demander de confirmation (retour du 07/12) : la suppression ne part
 * qu'au bout de quelques secondes. La fonction rendue l'annule.
 */
export function trashTag(tag: Doomed): () => void {
  const previous = waiting.get(tag.id)
  if (previous) clearTimeout(previous.timer)
  const timer = setTimeout(() => void remove(tag), TRASH_DELAY)
  waiting.set(tag.id, { tag, timer })
  return () => {
    clearTimeout(timer)
    waiting.delete(tag.id)
  }
}
