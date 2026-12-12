import { and, asc, count, eq, gt, isNull } from 'drizzle-orm'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { z } from 'zod'
import type { AccountsResponse, AuthStatusResponse, InviteResponse, ResetInfoResponse } from '../../shared/me'
import { closeSession, openSession, sha256 } from '../auth'
import { getDb } from '../db/client'
import { account, invite, passwordReset, session } from '../db/schema'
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

/** L'identifiant de l'administrateur connecté, ou null (la route répond alors 403). */
async function adminId(c: Context<AppEnv>): Promise<string | null> {
  const viewer = c.get('viewer')
  if (viewer.kind !== 'member' || viewer.role !== 'admin') return null
  const [row] = await getDb(c.env.DB)
    .select({ id: account.id })
    .from(account)
    .where(eq(account.username, viewer.username))
  return row?.id ?? null
}

/** Routes de l'administrateur (connecté) : inviter quelqu'un. */
export const inviteRoutes = new Hono<AppEnv>()

inviteRoutes.post('/', async (c) => {
  const creatorId = await adminId(c)
  if (!creatorId) return c.json({ error: 'Forbidden' }, 403)
  const code = newInviteCode()
  const expiresAt = Date.now() + INVITE_MS
  await getDb(c.env.DB)
    .insert(invite)
    .values({ codeHash: await sha256(code), createdBy: creatorId, expiresAt: new Date(expiresAt) })
  const body: InviteResponse = { code, expiresAt }
  return c.json(body, 201, { 'Cache-Control': 'no-store' })
})

/** Un lien de réinitialisation vaut 24 h : il se transmet le jour même. */
export const RESET_MS = 24 * 60 * 60 * 1000

/** Routes de l'administrateur : les comptes, et la réinitialisation de leur mot de passe. */
export const accountRoutes = new Hono<AppEnv>()

accountRoutes.get('/', async (c) => {
  if (!(await adminId(c))) return c.json({ error: 'Forbidden' }, 403)
  const rows = await getDb(c.env.DB)
    .select({ username: account.username, role: account.role })
    .from(account)
    .orderBy(asc(account.role), asc(account.createdAt), asc(account.username))
  const body: AccountsResponse = { accounts: rows }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

accountRoutes.post('/:username/reset', async (c) => {
  const creatorId = await adminId(c)
  if (!creatorId) return c.json({ error: 'Forbidden' }, 403)
  const db = getDb(c.env.DB)
  const [target] = await db
    .select({ id: account.id })
    .from(account)
    .where(eq(account.username, c.req.param('username').toLowerCase()))
  if (!target) return c.json({ error: 'Not found' }, 404)

  const code = newInviteCode()
  const expiresAt = Date.now() + RESET_MS
  await db.insert(passwordReset).values({
    codeHash: await sha256(code),
    accountId: target.id,
    createdBy: creatorId,
    expiresAt: new Date(expiresAt),
  })
  const body: InviteResponse = { code, expiresAt }
  return c.json(body, 201, { 'Cache-Control': 'no-store' })
})

/** Le lien de réinitialisation encore valable pour ce code, avec son compte. */
async function validReset(c: Context<AppEnv>, code: string) {
  const [row] = await getDb(c.env.DB)
    .select({ codeHash: passwordReset.codeHash, accountId: account.id, username: account.username })
    .from(passwordReset)
    .innerJoin(account, eq(account.id, passwordReset.accountId))
    .where(
      and(
        eq(passwordReset.codeHash, await sha256(normalizeInviteCode(code))),
        isNull(passwordReset.usedAt),
        gt(passwordReset.expiresAt, new Date()),
      ),
    )
  return row ?? null
}

/** À l'ouverture du lien : pour quel compte ? (L'iPhone met ainsi à jour le bon mot de passe.) */
authRoutes.get('/reset', async (c) => {
  const found = await validReset(c, c.req.query('code') ?? '')
  if (!found) return c.json({ error: 'Lien invalide ou expiré' }, 404)
  const body: ResetInfoResponse = { username: found.username }
  return c.json(body, 200, { 'Cache-Control': 'no-store' })
})

const resetBody = z.object({
  code: z.string().min(1).max(32),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(256),
})

/**
 * Nouveau mot de passe avec un lien de réinitialisation. Débloque le compte, ferme toutes ses
 * sessions (un éventuel voleur est déconnecté), puis connecte cet appareil.
 */
authRoutes.post('/reset', validate('json', resetBody), async (c) => {
  const { code, password } = c.req.valid('json')
  const found = await validReset(c, code)
  if (!found) return c.json({ error: 'Lien invalide ou expiré' }, 403)
  const db = getDb(c.env.DB)

  // Le lien ne sert qu'une fois, même s'il est ouvert deux fois au même instant.
  const used = await db
    .update(passwordReset)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordReset.codeHash, found.codeHash), isNull(passwordReset.usedAt)))
    .run()
  if (used.meta.changes !== 1) return c.json({ error: 'Lien invalide ou expiré' }, 403)

  const { hash, salt, iterations } = await hashPassword(password)
  await db
    .update(account)
    .set({
      passwordHash: hash,
      passwordSalt: salt,
      passwordIterations: iterations,
      failedLogins: 0,
      lockedUntil: null,
    })
    .where(eq(account.id, found.accountId))
  await db.delete(session).where(eq(session.accountId, found.accountId))
  await openSession(c, found.accountId)
  return c.json({ ok: true })
})
