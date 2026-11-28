export interface Env {
  /** Espace R2 qui contient les photos et l'index (index.json). */
  PHOTOS: R2Bucket
  /** Jeton secret exigé pour envoyer des photos (script de seed). */
  ADMIN_TOKEN?: string
}

/** Clés autorisées : lettres, chiffres, tirets, points, barres obliques. */
export const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._\/-]{0,200}$/

export function keyFromParams(param: string | string[] | undefined): string | null {
  const key = Array.isArray(param) ? param.join('/') : param
  if (!key || !SAFE_KEY.test(key) || key.includes('..')) return null
  return key
}
