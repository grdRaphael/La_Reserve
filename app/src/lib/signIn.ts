import type {
  AccountsResponse,
  AuthStatusResponse,
  InviteResponse,
  LoginError,
  ResetInfoResponse,
} from '../../shared/me'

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

/** Aucun compte encore ? Le premier se crée sans invitation. Null si le serveur ne répond pas. */
export async function fetchAuthStatus(): Promise<AuthStatusResponse | null> {
  try {
    const res = await fetch('/api/auth/status', { cache: 'no-store' })
    return res.ok ? ((await res.json()) as AuthStatusResponse) : null
  } catch {
    return null
  }
}

/** Création de compte (avec le code d'invitation, sauf pour le tout premier compte). */
export async function signUp(username: string, password: string, inviteCode: string): Promise<SignInResult> {
  let res: Response
  try {
    res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, ...(inviteCode.trim() ? { inviteCode } : {}) }),
    })
  } catch {
    return { ok: false, message: 'Pas de réseau. Vérifie la connexion et réessaie.' }
  }
  if (res.ok) return { ok: true }
  if (res.status === 409) return { ok: false, message: 'Cet identifiant est déjà pris. Choisis-en un autre.' }
  if (res.status === 403) {
    return {
      ok: false,
      message: inviteCode.trim()
        ? 'Ce code d’invitation n’est plus valable.'
        : 'Il faut un code d’invitation.',
    }
  }
  if (res.status === 400) {
    return {
      ok: false,
      message:
        'Identifiant : 2 à 32 lettres ou chiffres, sans espace. Mot de passe : 10 caractères au moins.',
    }
  }
  return { ok: false, message: 'Le serveur ne répond pas. Réessaie dans un instant.' }
}

/** Nouvelle invitation (administrateur) : le code, et le lien qui l'ouvre directement. */
export async function createInvite(): Promise<InviteResponse & { link: string }> {
  const res = await fetch('/api/invites', { method: 'POST' })
  if (!res.ok) throw new Error(`invite ${res.status}`)
  const invite = (await res.json()) as InviteResponse
  const link = `${window.location.origin}/?invitation=${encodeURIComponent(invite.code)}`
  return { ...invite, link }
}

/** Le compte d'un lien de réinitialisation, ou null s'il n'est plus valable. */
export async function fetchResetInfo(code: string): Promise<ResetInfoResponse | null> {
  try {
    const res = await fetch(`/api/auth/reset?code=${encodeURIComponent(code)}`, { cache: 'no-store' })
    return res.ok ? ((await res.json()) as ResetInfoResponse) : null
  } catch {
    return null
  }
}

/** Nouveau mot de passe avec un lien de réinitialisation ; connecte cet appareil. */
export async function resetPassword(code: string, password: string): Promise<SignInResult> {
  let res: Response
  try {
    res = await fetch('/api/auth/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, password }),
    })
  } catch {
    return { ok: false, message: 'Pas de réseau. Vérifie la connexion et réessaie.' }
  }
  if (res.ok) return { ok: true }
  if (res.status === 400) return { ok: false, message: 'Mot de passe : 10 caractères au moins.' }
  if (res.status === 403) return { ok: false, message: 'Ce lien n’est plus valable. Demande-en un nouveau.' }
  return { ok: false, message: 'Le serveur ne répond pas. Réessaie dans un instant.' }
}

/** Les comptes (administrateur). */
export async function fetchAccounts(): Promise<AccountsResponse['accounts']> {
  const res = await fetch('/api/accounts', { cache: 'no-store' })
  if (!res.ok) throw new Error(`accounts ${res.status}`)
  return ((await res.json()) as AccountsResponse).accounts
}

/** Lien de réinitialisation du mot de passe d'un compte (administrateur), valable 24 h. */
export async function createResetLink(username: string): Promise<InviteResponse & { link: string }> {
  const res = await fetch(`/api/accounts/${encodeURIComponent(username)}/reset`, { method: 'POST' })
  if (!res.ok) throw new Error(`reset ${res.status}`)
  const reset = (await res.json()) as InviteResponse
  const link = `${window.location.origin}/?reinitialisation=${encodeURIComponent(reset.code)}`
  return { ...reset, link }
}

/** Déconnexion de cet appareil, puis retour à l'écran de connexion. */
export async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
  window.location.assign('/')
}
