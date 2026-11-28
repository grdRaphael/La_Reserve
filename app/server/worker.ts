import { app } from './app'
import type { Env } from './env'

/**
 * Point d'entrée du Worker Cloudflare.
 * Les fichiers de l'app (dist/) sont servis directement par Cloudflare ;
 * seules les requêtes /api/* arrivent ici (voir run_worker_first dans wrangler.toml).
 */
export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>
