import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { closeSession, openSession } from '../auth'
import { getDb } from '../db/client'
import { account } from '../db/schema'
import type { AppEnv } from '../env'
import { hashPassword, verifyPassword } from '../password'
import { validate } from '../validate'

/** Après ce nombre d'erreurs d'affilée, le compte attend avant d'accepter un nouvel essai. */
export const MAX_FAILED_LOGINS = 5
const LOCK_MS = 15 * 60 * 1000
const MAX_LOCK_MS = 24 * 60 * 60 * 1000

/** 15 min au 5e essai raté, puis le double à chaque nouvelle erreur, sans dépasser 24 h. */
export function lockDuration(failedLogins: number): number {
  return Math.min(LOCK_MS * 2 ** (failedLogins - MAX_FAILED_LOGINS), MAX_LOCK_MS)
}

const loginBody = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
})

/**
 * Empreinte jetable : un identifiant inconnu prend le même temps qu'un mauvais mot de passe.
 * Calculée à la première demande (un Worker ne tire pas de hasard hors d'une requête).
 */
let decoy: ReturnType<typeof hashPassword> | null = null
const decoyHash = () => {
  decoy ??= hashPassword('pas-un-compte')
  return decoy
}

export const authRoutes = new Hono<AppEnv>()

/** Connexion : identifiant et mot de passe ; ouvre une session de 6 mois (cookie protégé). */
authRoutes.post('/login', validate('json', loginBody), async (c) => {
  const { username, password } = c.req.valid('json')
  const db = getDb(c.env.DB)
  const [found] = await db.select().from(account).where(eq(account.username, username.toLowerCase()))
  const refused = c.json({ error: 'Identifiant ou mot de passe incorrect' }, 401)

  if (!found) {
    await verifyPassword(password, await decoyHash())
    return refused
  }

  const now = Date.now()
  if (found.lockedUntil && found.lockedUntil.getTime() > now) {
    const retryAfter = Math.ceil((found.lockedUntil.getTime() - now) / 1000)
    return c.json({ error: 'Trop d’essais', retryAfter }, 429, { 'Retry-After': String(retryAfter) })
  }

  const ok = await verifyPassword(password, {
    hash: found.passwordHash,
    salt: found.passwordSalt,
    iterations: found.passwordIterations,
  })
  if (!ok) {
    const failedLogins = found.failedLogins + 1
    const lockedUntil = failedLogins >= MAX_FAILED_LOGINS ? new Date(now + lockDuration(failedLogins)) : null
    await db.update(account).set({ failedLogins, lockedUntil }).where(eq(account.id, found.id))
    return refused
  }

  await db.update(account).set({ failedLogins: 0, lockedUntil: null }).where(eq(account.id, found.id))
  await openSession(c, found.id)
  return c.json({ ok: true })
})

/** Déconnexion de cet appareil. */
authRoutes.post('/logout', async (c) => {
  await closeSession(c)
  return c.json({ ok: true })
})
