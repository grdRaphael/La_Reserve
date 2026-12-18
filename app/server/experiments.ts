import type { Viewer } from './auth'
import type { Env } from './env'

/**
 * Qui peut essayer les expérimentations (demande du 18/12) : le compte admin, et la démonstration
 * (choix du 18/12 : les essais se comparent sur la préversion). Le compte de l'utilisatrice
 * (membre) ne voit ni la section des réglages ni aucun changement. EXPERIMENTS = « off » coupe
 * tout, sans toucher au code.
 */
export function experimentsAllowed(viewer: Viewer | undefined, env: Pick<Env, 'EXPERIMENTS'>): boolean {
  if (env.EXPERIMENTS === 'off' || !viewer) return false
  return viewer.kind === 'demo' || viewer.role === 'admin'
}

/** Où sont gardés les choix d'un compte : un petit fichier JSON dans R2, comme la roue. */
export function experimentsKey(username: string): string {
  return `settings/experiments/${encodeURIComponent(username)}.json`
}
