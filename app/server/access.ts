import { createMiddleware } from 'hono/factory'
import { verifyWithJwks } from 'hono/jwt'
import type { HonoJsonWebKey } from 'hono/utils/jwt/jws'
import type { AppEnv } from './env'

/**
 * Qui fait la requête (ticket n°11, décisions du 12/12) :
 * - `member` : une personne autorisée, connectée avec le code reçu par e-mail (le développeur
 *   et l'utilisateur). Accès complet ; elle seule pourra importer depuis l'app.
 * - `service` : le script d'import, avec son jeton de service Access. Il n'a droit qu'à l'import.
 * - `demo` : la version de démonstration (préversion), ouverte aux visiteurs du portfolio,
 *   avec des photos d'exemple et sans import.
 */
export type Viewer = { kind: 'member'; email: string } | { kind: 'service'; name: string } | { kind: 'demo' }

export type AccessVariables = { viewer: Viewer }

/** Les clés publiques d'une équipe Access, qui servent à vérifier ses jetons. */
export type KeyProvider = (teamDomain: string) => Promise<HonoJsonWebKey[]>

/** Les clés changent rarement : on les garde une heure en mémoire. */
const KEYS_TTL_MS = 60 * 60 * 1000
const keyCache = new Map<string, { keys: HonoJsonWebKey[]; at: number }>()

/** Clés publiées par Cloudflare pour l'équipe (…/cdn-cgi/access/certs). */
export const remoteKeys: KeyProvider = async (teamDomain) => {
  const cached = keyCache.get(teamDomain)
  if (cached && Date.now() - cached.at < KEYS_TTL_MS) return cached.keys
  const res = await fetch(`${teamDomain}/cdn-cgi/access/certs`)
  if (!res.ok) throw new Error(`Access certs: ${res.status}`)
  const { keys } = (await res.json()) as { keys: HonoJsonWebKey[] }
  keyCache.set(teamDomain, { keys, at: Date.now() })
  return keys
}

/** Accepte « equipe.cloudflareaccess.com » comme « https://equipe.cloudflareaccess.com/ ». */
export function normalizeTeamDomain(teamDomain: string): string {
  const trimmed = teamDomain.trim().replace(/\/+$/, '')
  return trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`
}

/**
 * Vérifie, sur chaque appel à l'API, le jeton signé qu'Access ajoute (en-tête
 * Cf-Access-Jwt-Assertion) : signature, équipe, application, date d'expiration. Access bloque
 * déjà les inconnus avant le Worker ; cette vérification évite qu'une erreur de réglage dans
 * Cloudflare suffise à ouvrir l'API.
 *
 * Sans réglage Access : ouvert sur l'ordinateur et dans les tests, ouvert en démonstration sur
 * la préversion (PUBLIC_DEMO), et fermé partout ailleurs (la production ne s'ouvre jamais seule).
 */
export function requireAccess(getKeys: KeyProvider = remoteKeys) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const { ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: audience, APP_ENV, PUBLIC_DEMO } = c.env

    if (!teamDomain || !audience) {
      if (APP_ENV === 'local' || APP_ENV === 'test') {
        c.set('viewer', { kind: 'member', email: 'dev@localhost' })
        return next()
      }
      if (PUBLIC_DEMO === 'true' && APP_ENV !== 'production') {
        c.set('viewer', { kind: 'demo' })
        return next()
      }
      console.error('Cloudflare Access is not configured: ACCESS_TEAM_DOMAIN or ACCESS_AUD is missing')
      return c.json({ error: 'Access not configured' }, 503)
    }

    const token = c.req.header('Cf-Access-Jwt-Assertion')
    if (!token) return c.json({ error: 'Unauthorized' }, 401)

    let payload: Record<string, unknown>
    try {
      const issuer = normalizeTeamDomain(teamDomain)
      payload = await verifyWithJwks(token, {
        keys: await getKeys(issuer),
        allowedAlgorithms: ['RS256'],
        verification: { iss: issuer, aud: audience },
      })
    } catch {
      return c.json({ error: 'Unauthorized' }, 401)
    }

    if (typeof payload.email === 'string' && payload.email !== '') {
      c.set('viewer', { kind: 'member', email: payload.email })
      return next()
    }
    // Jeton de service (le script d'import) : pas d'e-mail, mais le nom du jeton.
    if (typeof payload.common_name === 'string' && payload.common_name !== '') {
      if (!c.req.path.startsWith('/api/import/') && c.req.path !== '/api/health') {
        return c.json({ error: 'Forbidden' }, 403)
      }
      c.set('viewer', { kind: 'service', name: payload.common_name })
      return next()
    }
    return c.json({ error: 'Unauthorized' }, 401)
  })
}
