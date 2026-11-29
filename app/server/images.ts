/**
 * Liens signés vers les images de R2. L'espace R2 reste privé : une image ne s'ouvre
 * qu'avec un lien que l'API a signé, et ce lien expire.
 *
 * L'expiration est arrondie au jour : un même lien reste identique toute la journée,
 * ce qui permet au téléphone de garder l'image en cache au lieu de la retélécharger.
 */

const DAY_MS = 24 * 60 * 60 * 1000
/** Préfixes des fichiers servis : miniatures, versions d'affichage, haute définition. */
export const IMAGE_PREFIXES = ['thumb/', 'display/', 'hd/'] as const

const encoder = new TextEncoder()
const keyCache = new Map<string, Promise<CryptoKey>>()

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret)
  if (!key) {
    key = crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
      'verify',
    ])
    keyCache.set(secret, key)
  }
  return key
}

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

/** Expiration du lien : fin du jour suivant (valable entre 24 et 48 h). */
export function linkExpiry(now = Date.now()): number {
  return (Math.floor(now / DAY_MS) + 2) * DAY_MS
}

export function isImageKey(key: string): boolean {
  return IMAGE_PREFIXES.some((prefix) => key.startsWith(prefix)) && !key.includes('..')
}

/** Lien signé vers une image, par exemple /api/img/display/abc.webp?exp=…&sig=… */
export async function signImageUrl(key: string, secret: string, now = Date.now()): Promise<string> {
  const exp = linkExpiry(now)
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(`${key}:${exp}`))
  return `/api/img/${key.split('/').map(encodeURIComponent).join('/')}?exp=${exp}&sig=${toBase64Url(signature)}`
}

/** Vérifie la signature (en temps constant) et la date d'expiration d'un lien. */
export async function verifyImageLink(
  key: string,
  exp: string | undefined,
  sig: string | undefined,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) <= now) return false
  const signature = fromBase64Url(sig)
  if (!signature) return false
  return crypto.subtle.verify('HMAC', await hmacKey(secret), signature, encoder.encode(`${key}:${exp}`))
}
