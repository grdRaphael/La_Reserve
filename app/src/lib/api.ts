/** Erreur renvoyée par l'API (401, 404, 500…). */
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API error ${status}`)
  }
}

/** Adresse qui fait passer le navigateur par l'écran de connexion d'Access. */
export const LOGIN_URL = '/api/login'
/** Adresse de déconnexion fournie par Cloudflare Access. */
export const LOGOUT_URL = '/cdn-cgi/access/logout'

const LAST_LOGIN_KEY = 'reserve:last-login-redirect'
/** En dessous de ce délai, on ne relance pas la connexion : on évite une boucle sans fin. */
const LOGIN_RETRY_DELAY_MS = 30_000

function readLastLogin(): number {
  try {
    return Number(sessionStorage.getItem(LAST_LOGIN_KEY)) || 0
  } catch {
    return 0
  }
}

function writeLastLogin(time: number) {
  try {
    sessionStorage.setItem(LAST_LOGIN_KEY, String(time))
  } catch {
    // stockage indisponible (navigation privée) : tant pis pour la protection anti-boucle
  }
}

/**
 * Quand la session Access a expiré, l'API répond par une redirection vers l'écran de
 * connexion d'Access. Un fetch ne peut pas la suivre (autre site) : on envoie donc toute
 * la page vers /api/login, qui passe par l'écran de connexion puis revient à l'accueil.
 */
function goToLogin(): Promise<never> {
  const now = Date.now()
  if (now - readLastLogin() < LOGIN_RETRY_DELAY_MS) {
    return Promise.reject(new ApiError(401))
  }
  writeLastLogin(now)
  window.location.assign(LOGIN_URL)
  // La page est en train de partir : on ne résout jamais la promesse.
  return new Promise(() => {})
}

/**
 * Lit une route de l'API en JSON.
 * `acceptedStatuses` : codes d'erreur dont le corps reste utile (ex. 503 pour /api/health).
 */
export async function apiGet<T>(path: string, acceptedStatuses: number[] = []): Promise<T> {
  const res = await fetch(path, { cache: 'no-store', credentials: 'same-origin', redirect: 'manual' })
  if (res.type === 'opaqueredirect') return goToLogin()
  if (!res.ok && !acceptedStatuses.includes(res.status)) throw new ApiError(res.status)
  return (await res.json()) as T
}
