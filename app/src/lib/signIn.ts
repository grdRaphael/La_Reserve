import type { LoginError } from '../../shared/me'

/** Événement lancé quand l'API répond « pas connecté » : l'app affiche alors l'écran de connexion. */
export const SIGNED_OUT_EVENT = 'reserve:signed-out'

/**
 * Surveille toutes les réponses de l'API : une session expirée ou supprimée (401) ramène à
 * l'écran de connexion, d'où que vienne l'appel (ticket n°11).
 */
export function watchSignedOut() {
  const original = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const res = await original(input, init)
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const path = new URL(url, window.location.href).pathname
    if (
      res.status === 401 &&
      path.startsWith('/api/') &&
      !path.startsWith('/api/auth/') &&
      !path.startsWith('/api/import/')
    ) {
      window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
    }
    return res
  }
}

export type SignInResult = { ok: true } | { ok: false; message: string }

/** Connexion : identifiant et mot de passe. */
export async function signIn(username: string, password: string): Promise<SignInResult> {
  let res: Response
  try {
    res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
  } catch {
    return { ok: false, message: 'Pas de réseau. Vérifie la connexion et réessaie.' }
  }
  if (res.ok) return { ok: true }
  const body = (await res.json().catch(() => ({}))) as Partial<LoginError>
  if (res.status === 429) {
    const minutes = Math.max(1, Math.ceil((body.retryAfter ?? 60) / 60))
    return { ok: false, message: `Trop d’essais. Réessaie dans ${minutes} min.` }
  }
  if (res.status === 401 || res.status === 400) {
    return { ok: false, message: 'Identifiant ou mot de passe incorrect.' }
  }
  return { ok: false, message: 'Le serveur ne répond pas. Réessaie dans un instant.' }
}

/** Déconnexion de cet appareil, puis retour à l'écran de connexion. */
export async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
  window.location.assign('/')
}
