/** Ressources Cloudflare accessibles par l'API (déclarées dans wrangler.toml). */
export interface Env {
  /** Base de données D1 : photos, tags, progression du jeu. */
  DB: D1Database
  /** Espace R2 privé : miniatures et versions d'affichage des photos. */
  PHOTOS: R2Bucket
  /** « production », « preview », ou « local » sur l'ordinateur (voir .dev.vars). */
  APP_ENV?: string
  /** Secret qui signe les liens vers les images (secret Cloudflare, jamais dans le dépôt). */
  IMAGE_SIGNING_KEY?: string
  /** Secret du script d'import, envoyé en « Authorization: Bearer … » (secret Cloudflare). */
  IMPORT_TOKEN?: string
}

export type AppEnv = { Bindings: Env }
