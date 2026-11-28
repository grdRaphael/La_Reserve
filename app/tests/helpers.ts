import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createApp } from '../server/app'
import type { Env } from '../server/env'

export const TEAM_DOMAIN = 'https://equipe-test.cloudflareaccess.com'
export const AUD = 'aud-de-test'

/** Fausse équipe Access : une paire de clés de test, comme celles que publie Cloudflare. */
const { privateKey, publicKey } = await generateKeyPair('RS256')
const publicJwk = { ...(await exportJWK(publicKey)), kid: 'cle-de-test', alg: 'RS256' }
const testKeySet = createLocalJWKSet({ keys: [publicJwk] })

/** L'API, branchée sur la fausse équipe Access. */
export const testApp = createApp({ getKeySet: () => testKeySet })

type TokenOptions = {
  email?: string | null
  issuer?: string
  audience?: string
  expiresIn?: string
  key?: CryptoKey
}

/** Fabrique un jeton comme ceux qu'Access ajoute aux requêtes. */
export async function accessToken({
  email = 'amie@example.com',
  issuer = TEAM_DOMAIN,
  audience = AUD,
  expiresIn = '1h',
  key = privateKey,
}: TokenOptions = {}): Promise<string> {
  return new SignJWT(email === null ? {} : { email })
    .setProtectedHeader({ alg: 'RS256', kid: 'cle-de-test' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key)
}

/** En-têtes d'une requête qui est passée par Access. */
export async function signedIn(options?: TokenOptions): Promise<RequestInit> {
  return { headers: { 'Cf-Access-Jwt-Assertion': await accessToken(options) } }
}

/** Fausse base et faux espace photos, pour tester l'API sans Cloudflare. */
export function fakeEnv({ dbUp = true, photosUp = true, access = true, appEnv = 'test' } = {}): Env {
  const fail = async () => {
    throw new Error('down')
  }
  return {
    APP_ENV: appEnv,
    ...(access ? { ACCESS_TEAM_DOMAIN: TEAM_DOMAIN, ACCESS_AUD: AUD } : {}),
    DB: {
      prepare: () => ({ first: dbUp ? async () => ({ ok: 1 }) : fail }),
    } as unknown as D1Database,
    PHOTOS: { head: photosUp ? async () => null : fail } as unknown as R2Bucket,
  }
}
