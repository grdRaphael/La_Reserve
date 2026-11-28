import { createMiddleware } from 'hono/factory'
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose'
import type { Env } from './env'

/** Personne connectée, telle que Cloudflare Access l'a vérifiée. */
export type AccessUser = { email: string }
export type AccessVariables = { user: AccessUser }

/** Donne les clés publiques qui servent à vérifier les jetons d'Access. */
export type KeySetProvider = (issuer: string) => JWTVerifyGetKey

const remoteKeySets = new Map<string, JWTVerifyGetKey>()

/** Clés publiées par Cloudflare, gardées en mémoire tant que le Worker tourne. */
export const remoteKeySet: KeySetProvider = (issuer) => {
  let keySet = remoteKeySets.get(issuer)
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
    remoteKeySets.set(issuer, keySet)
  }
  return keySet
}

/** Accepte « equipe.cloudflareaccess.com » comme « https://equipe.cloudflareaccess.com/ ». */
export function normalizeTeamDomain(teamDomain: string): string {
  const trimmed = teamDomain.trim().replace(/\/+$/, '')
  return trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`
}

/**
 * Vérifie le jeton qu'Access ajoute à chaque requête (en-tête Cf-Access-Jwt-Assertion).
 * Access bloque déjà les inconnus avant le Worker ; cette vérification évite qu'une
 * erreur de réglage dans Cloudflare suffise à ouvrir l'API.
 * En local seulement (APP_ENV=local, sans réglages Access), la vérification est sautée.
 */
export function requireAccess(getKeySet: KeySetProvider = remoteKeySet) {
  return createMiddleware<{ Bindings: Env; Variables: AccessVariables }>(async (c, next) => {
    const { ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: audience, APP_ENV } = c.env

    if (!teamDomain || !audience) {
      if (APP_ENV === 'local') {
        c.set('user', { email: 'dev@localhost' })
        return next()
      }
      console.error('Cloudflare Access is not configured: ACCESS_TEAM_DOMAIN or ACCESS_AUD is missing')
      return c.json({ error: 'Access not configured' }, 503)
    }

    const token = c.req.header('Cf-Access-Jwt-Assertion')
    if (!token) return c.json({ error: 'Unauthorized' }, 401)

    try {
      const issuer = normalizeTeamDomain(teamDomain)
      const { payload } = await jwtVerify(token, getKeySet(issuer), {
        issuer,
        audience,
        algorithms: ['RS256'],
      })
      if (typeof payload.email !== 'string' || payload.email === '') {
        return c.json({ error: 'Unauthorized' }, 401)
      }
      c.set('user', { email: payload.email })
    } catch {
      return c.json({ error: 'Unauthorized' }, 401)
    }

    return next()
  })
}
