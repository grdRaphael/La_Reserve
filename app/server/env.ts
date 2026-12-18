import type { AuthVariables } from './auth'

/** Ressources Cloudflare accessibles par l'API (déclarées dans wrangler.toml). */
export interface Env {
  /** Base de données D1 : photos, tags, progression du jeu. */
  DB: D1Database
  /** Espace R2 privé : miniatures et versions d'affichage des photos. */
  PHOTOS: R2Bucket
  /** Workers AI : suggestion des sujets (ticket n°43). Absent : pas de suggestions IA. */
  AI?: Ai
  /** « production », « preview », ou « local » sur l'ordinateur (voir .dev.vars). */
  APP_ENV?: string
  /** Secret qui signe les liens vers les images (secret Cloudflare, jamais dans le dépôt). */
  IMAGE_SIGNING_KEY?: string
  /** Secret du script d'import, envoyé en « Authorization: Bearer … » (secret Cloudflare). */
  IMPORT_TOKEN?: string
  /**
   * « true » : tri infini pour les tests (tout repart à trier une fois fini). Préversion et
   * ordinateur seulement, jamais en production (voir routes/dev.ts).
   */
  ENDLESS_SORT?: string
  /**
   * « true » : version de démonstration ouverte sans connexion, pour les visiteurs du portfolio
   * (préversion seulement, jamais en production : voir auth.ts).
   */
  PUBLIC_DEMO?: string
  /** Place autorisée dans l'espace photos, en Go (garde-fou des coûts, voir storageGuard.ts). */
  MAX_STORAGE_GB?: string
  /** Les fichiers de l'app (dist/), pour ceux qui passent d'abord par le Worker. */
  ASSETS?: Fetcher
  /** « off » : coupe l'accueil des îles, même pour l'admin (retour en arrière, voir islands.ts). */
  ISLANDS?: string
  /** « off » : coupe les expérimentations (thème du Refuge, tri simplifié), voir experiments.ts. */
  EXPERIMENTS?: string
}

export type AppEnv = { Bindings: Env; Variables: AuthVariables }
