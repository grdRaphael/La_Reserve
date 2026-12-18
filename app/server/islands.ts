import type { Viewer } from './auth'
import type { Env } from './env'

/**
 * L'accueil des îles (ticket n°78), en essai privé : seul le compte admin le voit, en production
 * comme sur l'ordinateur. Le compte de l'utilisatrice (membre) et la démonstration gardent
 * l'accueil actuel. ISLANDS = « off » le coupe pour tout le monde, sans toucher au code.
 */
export function islandsAllowed(viewer: Viewer | undefined, env: Pick<Env, 'ISLANDS'>): boolean {
  if (env.ISLANDS === 'off') return false
  return viewer?.kind === 'member' && viewer.role === 'admin'
}

/** Où sont rangées les illustrations dans l'espace R2 (jamais dans le dépôt public). */
export const ISLAND_ART_PREFIX = 'prive/iles/'

/** Noms acceptés : lettres, chiffres et tirets, en WebP ou en SVG. */
export const ISLAND_ART_NAME = /^[A-Za-z0-9-]{1,64}\.(webp|svg)$/

/** Le code de l'accueil des îles, construit à part (voir vite.config.ts). */
export const PRIVATE_ASSET_PREFIX = '/assets/prive-'

/** L'apparence de l'accueil des îles d'un compte (le ciel, les rochers, la taille des îles). */
export function islandLookKey(username: string): string {
  return `settings/island-look/${encodeURIComponent(username)}.json`
}
