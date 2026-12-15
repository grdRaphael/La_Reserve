import { Hono } from 'hono'
import { type ClientError, clientErrorsBody } from '../../shared/clientErrors'
import type { AppEnv } from '../env'
import { validate } from '../validate'

/**
 * Reçoit les erreurs de l'app et les écrit dans le journal du Worker : « Issues » de Cloudflare
 * les repère (console.error avec une Error), les regroupe et peut prévenir. Rien en base.
 */
export const clientErrorRoutes = new Hono<AppEnv>()

/**
 * Garde-fou : la démo est ouverte à tous, et le journal gratuit est limité par jour pour tout le
 * compte Cloudflare. Compteur propre à chaque instance du Worker : approximatif, mais suffisant.
 */
export const MAX_LOGGED_PER_MINUTE = 30
const MINUTE_MS = 60_000
let windowStart = 0
let logged = 0

function mayLog(now: number): boolean {
  if (now - windowStart >= MINUTE_MS) {
    windowStart = now
    logged = 0
  }
  logged += 1
  return logged <= MAX_LOGGED_PER_MINUTE
}

/** Refait une vraie Error, avec la pile de l'appareil : c'est elle que Cloudflare affiche et regroupe. */
function toError(report: ClientError): Error {
  const error = new Error(report.message)
  error.name = `App ${report.name}`
  const title = `${error.name}: ${report.message}`
  // Safari n'écrit que les lignes de la pile ; Chrome répète le message avant (« TypeError: … »).
  const lines = report.stack.split('\n')
  const frames = lines.filter((line) => /^\s*at\s|:\d+:\d+\)?$/.test(line))
  error.stack = [title, ...frames].join('\n')
  return error
}

clientErrorRoutes.post('/', validate('json', clientErrorsBody), (c) => {
  const device = (c.req.header('User-Agent') ?? '').slice(0, 300)
  for (const report of c.req.valid('json').errors) {
    if (!mayLog(Date.now())) break
    console.error(toError(report), {
      source: report.source,
      build: report.build,
      at: new Date(report.at).toISOString(),
      device,
      components: report.components,
    })
  }
  return c.body(null, 204)
})
