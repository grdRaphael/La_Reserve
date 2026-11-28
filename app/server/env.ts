/** Ressources Cloudflare accessibles par l'API (déclarées dans wrangler.toml). */
export interface Env {
  /** Base de données D1 : photos, tags, progression du jeu. */
  DB: D1Database
  /** Espace R2 privé : miniatures et versions d'affichage des photos. */
  PHOTOS: R2Bucket
  /** « production », « preview », ou « local » sur l'ordinateur (voir .dev.vars). */
  APP_ENV?: string
  /** Adresse de l'équipe Cloudflare Access, par exemple https://equipe.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string
  /** Identifiant (« Application Audience tag ») de l'application Access qui protège l'app. */
  ACCESS_AUD?: string
}
