import { and, eq, gt } from 'drizzle-orm'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { getDb } from './db/client'
import { account, session } from './db/schema'
import type { AppEnv } from './env'

/**
 * Connexion privée (ticket n°11, décisions du 12/12) : identifiant et mot de passe.
 * - `member` : un compte connecté (l'utilisateur, ou le développeur). Accès complet, import compris.
 * - `demo` : la version de démonstration (préversion, PUBLIC_DEMO), ouverte aux visiteurs du
 *   portfolio, avec des photos d'exemple et sans import.
 */
export type Role = 'admin' | 'member'
export type Viewer = { kind: 'member'; username: string; role: Role } | { kind: 'demo' }
export type AuthVariables = { viewer: Viewer }

export const SESSION_COOKIE = 'reserve_session'
const DAY_MS = 24 * 60 * 60 * 1000
/** Une session dure 6 mois et se prolonge à chaque utilisation : on ne se reconnecte presque jamais. */
export const SESSION_MS = 180 * DAY_MS

/** Routes ouvertes sans connexion : l'état du serveur, la connexion elle-même, et l'import (qui a sa clé). */
function isPublic(path: string): boolean {
  return path === '/api/health' || path.startsWith('/api/auth/') || path.startsWith('/api/import/')
}

/** Empreinte SHA-256 en hexadécimal : la base ne garde jamais le jeton du cookie lui-même. */
export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function writeCookie(c: Context<AppEnv>, token: string, expiresAt: number) {
  setCookie(c, SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    // En local (http://localhost), le navigateur garderait quand même un cookie Secure,
    // mais l'ordinateur n'en a pas besoin : il est connecté d'office.
    secure: true,
    sameSite: 'Lax',
    expires: new Date(expiresAt),
  })
}

/** Ouvre une session pour ce compte et pose le cookie. */
export async function openSession(c: Context<AppEnv>, accountId: string) {
  const token = randomToken()
  const expiresAt = Date.now() + SESSION_MS
  await getDb(c.env.DB)
    .insert(session)
    .values({ tokenHash: await sha256(token), accountId, expiresAt: new Date(expiresAt) })
  writeCookie(c, token, expiresAt)
}

/** Ferme la session de ce navigateur (le cookie et sa ligne en base). */
export async function closeSession(c: Context<AppEnv>) {
  const token = getCookie(c, SESSION_COOKIE)
  if (token)
    await getDb(c.env.DB)
      .delete(session)
      .where(eq(session.tokenHash, await sha256(token)))
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true })
}

/** Le compte de ce cookie, si la session est valable ; la prolonge au passage (une fois par jour au plus). */
async function memberFromCookie(c: Context<AppEnv>): Promise<{ username: string; role: Role } | null> {
  const token = getCookie(c, SESSION_COOKIE)
  if (!token) return null
  const db = getDb(c.env.DB)
  const tokenHash = await sha256(token)
  const now = Date.now()
  const [row] = await db
    .select({ username: account.username, role: account.role, expiresAt: session.expiresAt })
    .from(session)
    .innerJoin(account, eq(account.id, session.accountId))
    .where(and(eq(session.tokenHash, tokenHash), gt(session.expiresAt, new Date(now))))
  if (!row) return null

  if (row.expiresAt.getTime() - now < SESSION_MS - DAY_MS) {
    const expiresAt = now + SESSION_MS
    await db
      .update(session)
      .set({ expiresAt: new Date(expiresAt) })
      .where(eq(session.tokenHash, tokenHash))
    writeCookie(c, token, expiresAt)
  }
  return { username: row.username, role: row.role }
}

/**
 * Sur chaque appel à l'API : qui fait la requête. Sans compte connecté, seules les routes
 * publiques répondent (401 ailleurs).
 * Sur l'ordinateur et dans les tests, on est connecté d'office (« dev ») ; sur la préversion,
 * PUBLIC_DEMO ouvre la démonstration. La production n'est jamais ouverte sans connexion.
 */
export function requireLogin() {
  return createMiddleware<AppEnv>(async (c, next) => {
    const { APP_ENV, PUBLIC_DEMO } = c.env
    if (APP_ENV === 'local' || APP_ENV === 'test') {
      c.set('viewer', { kind: 'member', username: 'dev', role: 'admin' })
      return next()
    }
    if (PUBLIC_DEMO === 'true' && APP_ENV !== 'production') {
      c.set('viewer', { kind: 'demo' })
      return next()
    }

    const member = await memberFromCookie(c)
    if (member) {
      c.set('viewer', { kind: 'member', ...member })
      return next()
    }
    if (isPublic(c.req.path)) return next()
    return c.json({ error: 'Unauthorized' }, 401)
  })
}
