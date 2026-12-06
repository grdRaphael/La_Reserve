import { analyzeBacklog } from './aiService'
import { app } from './app'
import type { Env } from './env'

/**
 * Point d'entrée du Worker Cloudflare.
 * Les fichiers de l'app (dist/) sont servis directement par Cloudflare ;
 * seules les requêtes /api/* arrivent ici (voir run_worker_first dans wrangler.toml).
 */
export default {
  fetch: app.fetch,
  /** Toutes les 10 minutes : l'IA avance l'analyse des photos (ticket n°43, offre gratuite). */
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(analyzeBacklog(env))
  },
} satisfies ExportedHandler<Env>
