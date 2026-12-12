import { and, count, eq, gt, isNull } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import type { AuthStatusResponse, InviteResponse } from '../../shared/me'
import { closeSession, openSession, sha256 } from '../auth'
import { getDb } from '../db/client'
import { account, invite } from '../db/schema'
import type { AppEnv } from '../env'
import { INVITE_MS, newInviteCode, normalizeInviteCode } from '../invites'
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from '../password'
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

// La démonstration n'a pas de comptes : ni connexion, ni inscription.
authRoutes.use('*', async (c, next) => {
  if (c.get('viewer')?.kind === 'demo') return c.json({ error: 'Not found' }, 404)
  return next()
})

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

const signupBody = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{2,32}$/),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(256),
  inviteCode: z.string().max(32).optional(),
})

/** Avant l'écran de connexion : faut-il une invitation pour créer un compte ? */
authRoutes.get('/status', async (c) => {
  const [row] = await getDb(c.env.DB).select({ total: count() }).from(account)
  const body: AuthStatusResponse = { firstAccount: (row?.total ?? 0) === 0 }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

/**
 * Création de compte. Le tout premier compte devient administrateur, sans invitation ;
 * ensuite, il faut un code d'invitation valable (créé par l'administrateur, à usage unique).
 */
authRoutes.post('/signup', validate('json', signupBody), async (c) => {
  const { username, password, inviteCode } = c.req.valid('json')
  const db = getDb(c.env.DB)
  const now = new Date()

  const [row] = await db.select({ total: count() }).from(account)
  const first = (row?.total ?? 0) === 0
  let codeHash: string | null = null
  if (!first) {
    if (!inviteCode) return c.json({ error: 'Invitation requise' }, 403)
    codeHash = await sha256(normalizeInviteCode(inviteCode))
    const [valid] = await db
      .select({ codeHash: invite.codeHash })
      .from(invite)
      .where(and(eq(invite.codeHash, codeHash), isNull(invite.usedAt), gt(invite.expiresAt, now)))
    if (!valid) return c.json({ error: 'Invitation invalide ou expirée' }, 403)
  }

  const [taken] = await db.select({ id: account.id }).from(account).where(eq(account.username, username))
  if (taken) return c.json({ error: 'Identifiant déjà pris' }, 409)

  const id = crypto.randomUUID()
  const { hash, salt, iterations } = await hashPassword(password)
  await db.insert(account).values({
    id,
    username,
    passwordHash: hash,
    passwordSalt: salt,
    passwordIterations: iterations,
    role: first ? 'admin' : 'member',
  })

  if (codeHash) {
    // L'invitation ne sert qu'une fois, même si deux personnes l'utilisent au même instant.
    const used = await db
      .update(invite)
      .set({ usedBy: id, usedAt: now })
      .where(and(eq(invite.codeHash, codeHash), isNull(invite.usedAt)))
      .run()
    if (used.meta.changes !== 1) {
      await db.delete(account).where(eq(account.id, id))
      return c.json({ error: 'Invitation invalide ou expirée' }, 403)
    }
  }

  await openSession(c, id)
  return c.json({ ok: true }, 201)
})

/** Routes de l'administrateur (connecté) : inviter quelqu'un. */
export const inviteRoutes = new Hono<AppEnv>()

inviteRoutes.post('/', async (c) => {
  const viewer = c.get('viewer')
  if (viewer.kind !== 'member' || viewer.role !== 'admin') return c.json({ error: 'Forbidden' }, 403)
  const db = getDb(c.env.DB)
  const [creator] = await db
    .select({ id: account.id })
    .from(account)
    .where(eq(account.username, viewer.username))
  if (!creator) return c.json({ error: 'Forbidden' }, 403)

  const code = newInviteCode()
  const expiresAt = Date.now() + INVITE_MS
  await db
    .insert(invite)
    .values({ codeHash: await sha256(code), createdBy: creator.id, expiresAt: new Date(expiresAt) })
  const body: InviteResponse = { code, expiresAt }
  return c.json(body, 201, { 'Cache-Control': 'no-store' })
})
