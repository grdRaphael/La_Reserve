import { z } from 'zod'

/**
 * Erreurs survenues sur l'appareil (suivi des erreurs, 15/12). L'app les envoie au serveur, qui
 * les écrit dans son journal : Cloudflare (« Issues ») les regroupe avec celles du serveur.
 */

/** D'où vient l'erreur : un écran planté, un script, ou une promesse sans « catch ». */
export const CLIENT_ERROR_SOURCES = ['render', 'script', 'promise'] as const

/**
 * Tailles maximales, appliquées par l'app avant l'envoi et vérifiées par le serveur. Un envoi
 * complet reste sous 64 Ko : au-delà, le navigateur refuse une requête « keepalive ».
 */
export const CLIENT_ERROR_LIMITS = { name: 80, message: 500, stack: 2000, build: 40 } as const
/** Erreurs au plus par envoi (et gardées sur l'appareil en attendant le réseau). */
export const MAX_CLIENT_ERRORS = 10

export const clientErrorSchema = z.object({
  source: z.enum(CLIENT_ERROR_SOURCES),
  name: z.string().max(CLIENT_ERROR_LIMITS.name),
  message: z.string().max(CLIENT_ERROR_LIMITS.message),
  stack: z.string().max(CLIENT_ERROR_LIMITS.stack),
  /** Les composants React autour de l'écran planté. */
  components: z.string().max(CLIENT_ERROR_LIMITS.stack).optional(),
  /** Le commit de l'app installée : elle peut être plus ancienne que le serveur. */
  build: z.string().max(CLIENT_ERROR_LIMITS.build),
  at: z.number().int().min(0),
})
export type ClientError = z.infer<typeof clientErrorSchema>

export const clientErrorsBody = z.object({
  errors: z.array(clientErrorSchema).min(1).max(MAX_CLIENT_ERRORS),
})
