/**
 * Empreinte des mots de passe (ticket n°11) : PBKDF2-SHA256, intégré aux Workers et à Node,
 * sans bibliothèque. Le mot de passe n'est jamais stocké : seulement son empreinte et un sel.
 * Sert au Worker (connexion) et au script qui crée les comptes (scripts/account.ts).
 */

/** Le maximum accepté par les Workers Cloudflare. */
export const PASSWORD_ITERATIONS = 100_000

export type PasswordHash = { hash: string; salt: string; iterations: number }

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return new Uint8Array(bits)
}

export async function hashPassword(
  password: string,
  iterations = PASSWORD_ITERATIONS,
): Promise<PasswordHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { hash: toBase64(await derive(password, salt, iterations)), salt: toBase64(salt), iterations }
}

/** Compare en temps constant : le temps de réponse ne dit pas combien d'octets sont bons. */
export async function verifyPassword(password: string, stored: PasswordHash): Promise<boolean> {
  const expected = fromBase64(stored.hash)
  const actual = await derive(password, fromBase64(stored.salt), stored.iterations)
  if (actual.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= (actual[i] ?? 0) ^ (expected[i] ?? 0)
  return diff === 0
}

/** Règle minimale : assez long pour ne pas se deviner (l'iPhone propose bien plus long). */
export const MIN_PASSWORD_LENGTH = 10
