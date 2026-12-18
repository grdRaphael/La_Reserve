import { analyzeBacklog } from './aiService'
import { app, privateAssets } from './app'
import type { Env } from './env'
import { PRIVATE_ASSET_PREFIX } from './islands'

/**
 * Point d'entrée du Worker Cloudflare.
 * Les fichiers de l'app (dist/) sont servis directement par Cloudflare ;
 * seules les requêtes /api/* arrivent ici, et le code privé de l'accueil des îles, vérifié avant
 * d'être servi (voir run_worker_first dans wrangler.toml).
 */
export default {
  fetch: (request, env, ctx) =>
    new URL(request.url).pathname.startsWith(PRIVATE_ASSET_PREFIX)
      ? privateAssets.fetch(request, env, ctx)
      : app.fetch(request, env, ctx),
  /** Toutes les 10 minutes : l'IA avance l'analyse des photos (ticket n°43, offre gratuite). */
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(analyzeBacklog(env))
  },
} satisfies ExportedHandler<Env>
