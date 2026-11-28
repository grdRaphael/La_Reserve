/** Ressources Cloudflare accessibles par l'API (déclarées dans wrangler.toml). */
export interface Env {
  /** Base de données D1 : photos, tags, progression du jeu. */
  DB: D1Database
  /** Espace R2 privé : miniatures et versions d'affichage des photos. */
  PHOTOS: R2Bucket
  /** « production », « preview » ou absent en local. */
  APP_ENV?: string
}
