import { describe, expect, it } from 'vitest'
import { SESSION_COOKIE, SESSION_MS, sha256 } from '../server/auth'
import { hashPassword } from '../server/password'
import { lockDuration, MAX_FAILED_LOGINS } from '../server/routes/auth'
import type {
  AccountsResponse,
  AuthStatusResponse,
  InviteResponse,
  LoginError,
  MeResponse,
  ResetInfoResponse,
} from '../shared/me'
import { createTestApi } from './fake-cloudflare'

const PASSWORD = 'un-long-mot-de-passe'

/** L'API réglée comme en production, avec un compte « camille ». */
async function productionApi() {
  const api = createTestApi({ APP_ENV: 'production' })
  // Peu d'itérations dans les tests : le calcul est le même, en plus rapide.
  const { hash, salt, iterations } = await hashPassword(PASSWORD, 1000)
  api.sqlite
    .prepare(
      'INSERT INTO account (id, username, password_hash, password_salt, password_iterations) VALUES (?, ?, ?, ?, ?)',
    )
    .run('acc-1', 'camille', hash, salt, iterations)
  const login = (username: string, password: string) =>
    api.json('POST', '/api/auth/login', { username, password })
  return { ...api, login }
}

/** Le cookie de session posé par une réponse, prêt à renvoyer. */
function sessionCookie(res: Response): string {
  const header = res.headers.get('Set-Cookie') ?? ''
  const match = header.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))
  if (!match?.[1]) throw new Error(`pas de cookie de session : ${header}`)
  return `${SESSION_COOKIE}=${match[1]}`
}

describe('connexion privée par identifiant et mot de passe (ticket n°11)', () => {
  it('refuse tout sans connexion, sauf l’état du serveur', async () => {
    const api = await productionApi()
    expect((await api.request('/api/me')).status).toBe(401)
    expect((await api.request('/api/photos/next')).status).toBe(401)
    expect((await api.request('/api/progress')).status).toBe(401)
    expect((await api.request('/api/health')).status).toBe(200)
  })

  it('connecte avec le bon mot de passe, avec un cookie protégé de 6 mois', async () => {
    const api = await productionApi()
    const res = await api.login('Camille ', PASSWORD)
    expect(res.status).toBe(200)
    const header = res.headers.get('Set-Cookie') ?? ''
    expect(header).toContain('HttpOnly')
    expect(header).toContain('Secure')
    expect(header).toContain('SameSite=Lax')

    const me = await api.request('/api/me', { headers: { Cookie: sessionCookie(res) } })
    expect((await me.json()) as MeResponse).toEqual({
      username: 'camille',
      canImport: true,
      isAdmin: false,
      demo: false,
      islands: false,
      experiments: false,
    })

    const [row] = api.sqlite.prepare('SELECT token_hash, expires_at FROM session').all() as {
      token_hash: string
      expires_at: number
    }[]
    const token = sessionCookie(res).split('=')[1] ?? ''
    expect(row?.token_hash).toBe(await sha256(token))
    expect(row?.token_hash).not.toContain(token)
    expect(Math.abs((row?.expires_at ?? 0) - (Date.now() + SESSION_MS))).toBeLessThan(5000)
  })

  it('refuse un mauvais mot de passe ou un identifiant inconnu, avec le même message', async () => {
    const api = await productionApi()
    const wrong = await api.login('camille', 'pas-le-bon')
    const unknown = await api.login('personne', PASSWORD)
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await wrong.json()).toEqual(await unknown.json())
    expect(wrong.headers.get('Set-Cookie')).toBeNull()
  })

  it('bloque le compte après 5 erreurs, même avec le bon mot de passe ensuite', async () => {
    const api = await productionApi()
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) await api.login('camille', `faux-${i}`)
    const res = await api.login('camille', PASSWORD)
    expect(res.status).toBe(429)
    const body = (await res.json()) as LoginError
    expect(body.retryAfter).toBeGreaterThan(14 * 60)
    expect(lockDuration(MAX_FAILED_LOGINS)).toBe(15 * 60 * 1000)
    expect(lockDuration(MAX_FAILED_LOGINS + 1)).toBe(30 * 60 * 1000)
    expect(lockDuration(50)).toBe(24 * 60 * 60 * 1000)
  })

  it('remet le compteur à zéro après une bonne connexion', async () => {
    const api = await productionApi()
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) await api.login('camille', `faux-${i}`)
    expect((await api.login('camille', PASSWORD)).status).toBe(200)
    const row = api.sqlite.prepare('SELECT failed_logins FROM account').get() as { failed_logins: number }
    expect(row.failed_logins).toBe(0)
  })

  it('refuse un cookie inventé ou une session expirée', async () => {
    const api = await productionApi()
    const fake = await api.request('/api/me', { headers: { Cookie: `${SESSION_COOKIE}=invente` } })
    expect(fake.status).toBe(401)

    const cookie = sessionCookie(await api.login('camille', PASSWORD))
    api.sqlite.prepare('UPDATE session SET expires_at = ?').run(Date.now() - 1000)
    expect((await api.request('/api/me', { headers: { Cookie: cookie } })).status).toBe(401)
  })

  it('prolonge la session quand on revient après plus d’un jour', async () => {
    const api = await productionApi()
    const cookie = sessionCookie(await api.login('camille', PASSWORD))
    const soon = Date.now() + 10 * 24 * 60 * 60 * 1000
    api.sqlite.prepare('UPDATE session SET expires_at = ?').run(soon)
    const res = await api.request('/api/me', { headers: { Cookie: cookie } })
    expect(res.status).toBe(200)
    expect(res.headers.get('Set-Cookie')).toContain(SESSION_COOKIE)
    const row = api.sqlite.prepare('SELECT expires_at FROM session').get() as { expires_at: number }
    expect(row.expires_at).toBeGreaterThan(soon)
  })

  it('déconnecte : la session est supprimée et le cookie effacé', async () => {
    const api = await productionApi()
    const cookie = sessionCookie(await api.login('camille', PASSWORD))
    const out = await api.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } })
    expect(out.status).toBe(200)
    expect(out.headers.get('Set-Cookie')).toContain('Max-Age=0')
    expect((await api.request('/api/me', { headers: { Cookie: cookie } })).status).toBe(401)
  })

  it('laisse le script importer avec sa clé, sans compte', async () => {
    const api = await productionApi()
    expect((await api.request('/api/import/photos', { headers: api.asImporter })).status).toBe(200)
    expect((await api.request('/api/import/photos')).status).toBe(401)
  })

  it('laisse un compte connecté importer depuis l’app, mais pas tout effacer (ticket n°14)', async () => {
    const api = await productionApi()
    const cookie = sessionCookie(await api.login('camille', PASSWORD))
    expect((await api.request('/api/import/photos', { headers: { Cookie: cookie } })).status).toBe(200)
    const catalog = await api.json('POST', '/api/import/catalog', {}, { Cookie: cookie })
    expect(catalog.status).toBe(200)
    const wipe = await api.request('/api/import/restore/wipe', {
      method: 'POST',
      headers: { Cookie: cookie },
    })
    expect(wipe.status).toBe(401)
  })

  it('ouvre la démonstration sur la préversion, sans import', async () => {
    const api = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    const me = await api.request('/api/me')
    expect((await me.json()) as MeResponse).toEqual({
      username: null,
      canImport: false,
      isAdmin: false,
      demo: true,
      islands: false,
      experiments: true,
    })
    expect((await api.request('/api/import/photos')).status).toBe(401)
  })

  it('ne s’ouvre jamais en production, même si la démo est demandée', async () => {
    const api = createTestApi({ APP_ENV: 'production', PUBLIC_DEMO: 'true' })
    expect((await api.request('/api/me')).status).toBe(401)
  })

  it('reste fermée sur la préversion sans la démo', async () => {
    expect((await createTestApi({ APP_ENV: 'preview' }).request('/api/me')).status).toBe(401)
  })

  it('connecte d’office sur l’ordinateur', async () => {
    const res = await createTestApi({ APP_ENV: 'local' }).request('/api/me')
    expect((await res.json()) as MeResponse).toEqual({
      username: 'dev',
      canImport: true,
      isAdmin: true,
      demo: false,
      islands: true,
      experiments: true,
    })
  })
})

describe('création de compte avec invitation (ticket n°11)', () => {
  const signup = (api: ReturnType<typeof createTestApi>, body: Record<string, string>) =>
    api.json('POST', '/api/auth/signup', body)

  it('crée le premier compte sans invitation, administrateur et connecté', async () => {
    const api = createTestApi({ APP_ENV: 'production' })
    const status = (await (await api.request('/api/auth/status')).json()) as AuthStatusResponse
    expect(status.firstAccount).toBe(true)

    const res = await signup(api, { username: 'Raphael', password: 'mot-de-passe-long' })
    expect(res.status).toBe(201)
    const me = await api.request('/api/me', { headers: { Cookie: sessionCookie(res) } })
    expect((await me.json()) as MeResponse).toEqual({
      username: 'raphael',
      canImport: true,
      isAdmin: true,
      demo: false,
      islands: true,
      experiments: true,
    })
    const after = (await (await api.request('/api/auth/status')).json()) as AuthStatusResponse
    expect(after.firstAccount).toBe(false)
  })

  it('refuse un deuxième compte sans invitation, ou avec un code inventé', async () => {
    const api = createTestApi({ APP_ENV: 'production' })
    await signup(api, { username: 'raphael', password: 'mot-de-passe-long' })
    expect((await signup(api, { username: 'autre', password: 'mot-de-passe-long' })).status).toBe(403)
    const fake = await signup(api, {
      username: 'autre',
      password: 'mot-de-passe-long',
      inviteCode: 'AAAAA-BBBBB',
    })
    expect(fake.status).toBe(403)
    const total = api.sqlite.prepare('SELECT count(*) AS n FROM account').get() as { n: number }
    expect(total.n).toBe(1)
  })

  it('laisse l’administrateur inviter, une seule fois par code', async () => {
    const api = createTestApi({ APP_ENV: 'production' })
    const admin = sessionCookie(await signup(api, { username: 'raphael', password: 'mot-de-passe-long' }))
    const res = await api.request('/api/invites', { method: 'POST', headers: { Cookie: admin } })
    expect(res.status).toBe(201)
    const { code } = (await res.json()) as InviteResponse
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/)

    // Le code tapé en minuscules et sans tiret marche aussi.
    const typed = code.toLowerCase().replace('-', ' ')
    const friend = await signup(api, { username: 'amie', password: 'autre-mot-de-passe', inviteCode: typed })
    expect(friend.status).toBe(201)
    const me = await api.request('/api/me', { headers: { Cookie: sessionCookie(friend) } })
    expect(((await me.json()) as MeResponse).isAdmin).toBe(false)

    const again = await signup(api, {
      username: 'troisieme',
      password: 'mot-de-passe-long',
      inviteCode: code,
    })
    expect(again.status).toBe(403)
  })

  it('refuse une invitation expirée', async () => {
    const api = createTestApi({ APP_ENV: 'production' })
    const admin = sessionCookie(await signup(api, { username: 'raphael', password: 'mot-de-passe-long' }))
    const { code } = (await (
      await api.request('/api/invites', { method: 'POST', headers: { Cookie: admin } })
    ).json()) as InviteResponse
    api.sqlite.prepare('UPDATE invite SET expires_at = ?').run(Date.now() - 1000)
    const res = await signup(api, { username: 'amie', password: 'autre-mot-de-passe', inviteCode: code })
    expect(res.status).toBe(403)
  })

  it('ne laisse inviter que l’administrateur connecté', async () => {
    const api = createTestApi({ APP_ENV: 'production' })
    const admin = sessionCookie(await signup(api, { username: 'raphael', password: 'mot-de-passe-long' }))
    expect((await api.request('/api/invites', { method: 'POST' })).status).toBe(401)
    const { code } = (await (
      await api.request('/api/invites', { method: 'POST', headers: { Cookie: admin } })
    ).json()) as InviteResponse
    const member = sessionCookie(
      await signup(api, { username: 'amie', password: 'autre-mot-de-passe', inviteCode: code }),
    )
    expect((await api.request('/api/invites', { method: 'POST', headers: { Cookie: member } })).status).toBe(
      403,
    )
  })

  it('refuse un identifiant déjà pris, un mot de passe trop court ou un identifiant bizarre', async () => {
    const api = createTestApi({ APP_ENV: 'production' })
    const admin = sessionCookie(await signup(api, { username: 'raphael', password: 'mot-de-passe-long' }))
    const { code } = (await (
      await api.request('/api/invites', { method: 'POST', headers: { Cookie: admin } })
    ).json()) as InviteResponse
    expect(
      (await signup(api, { username: 'raphael', password: 'mot-de-passe-long', inviteCode: code })).status,
    ).toBe(409)
    expect((await signup(api, { username: 'amie', password: 'court', inviteCode: code })).status).toBe(400)
    expect(
      (await signup(api, { username: "a'; --", password: 'mot-de-passe-long', inviteCode: code })).status,
    ).toBe(400)
    // Les refus n'ont pas consommé l'invitation.
    expect(
      (await signup(api, { username: 'amie', password: 'mot-de-passe-long', inviteCode: code })).status,
    ).toBe(201)
  })

  it('n’a ni connexion ni inscription sur la démo', async () => {
    const api = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    expect((await signup(api, { username: 'visiteur', password: 'mot-de-passe-long' })).status).toBe(404)
    expect((await api.json('POST', '/api/auth/login', { username: 'x', password: 'y' })).status).toBe(404)
  })
})

describe('réinitialisation du mot de passe par l’administrateur (ticket n°11)', () => {
  /** Un administrateur et un membre invité, chacun connecté. */
  async function twoAccounts() {
    const api = createTestApi({ APP_ENV: 'production' })
    const admin = sessionCookie(
      await api.json('POST', '/api/auth/signup', { username: 'raphael', password: 'mot-de-passe-long' }),
    )
    const { code } = (await (
      await api.request('/api/invites', { method: 'POST', headers: { Cookie: admin } })
    ).json()) as InviteResponse
    const member = sessionCookie(
      await api.json('POST', '/api/auth/signup', {
        username: 'amie',
        password: 'ancien-mot-de-passe',
        inviteCode: code,
      }),
    )
    const resetFor = async (username: string, cookie = admin) =>
      api.request(`/api/accounts/${username}/reset`, { method: 'POST', headers: { Cookie: cookie } })
    return { api, admin, member, resetFor }
  }

  it('liste les comptes pour l’administrateur seulement', async () => {
    const { api, admin, member } = await twoAccounts()
    const res = await api.request('/api/accounts', { headers: { Cookie: admin } })
    expect(((await res.json()) as AccountsResponse).accounts).toEqual([
      { username: 'raphael', role: 'admin' },
      { username: 'amie', role: 'member' },
    ])
    expect((await api.request('/api/accounts', { headers: { Cookie: member } })).status).toBe(403)
    expect((await api.request('/api/accounts')).status).toBe(401)
  })

  it('change le mot de passe avec le lien, une seule fois, et déconnecte les autres appareils', async () => {
    const { api, member, resetFor } = await twoAccounts()
    const { code } = (await (await resetFor('amie')).json()) as InviteResponse

    const info = await api.request(`/api/auth/reset?code=${encodeURIComponent(code)}`)
    expect((await info.json()) as ResetInfoResponse).toEqual({ username: 'amie' })

    const res = await api.json('POST', '/api/auth/reset', { code, password: 'nouveau-mot-de-passe' })
    expect(res.status).toBe(200)
    const me = await api.request('/api/me', { headers: { Cookie: sessionCookie(res) } })
    expect(((await me.json()) as MeResponse).username).toBe('amie')

    // L'ancienne session est fermée, l'ancien mot de passe ne marche plus, le nouveau oui.
    expect((await api.request('/api/me', { headers: { Cookie: member } })).status).toBe(401)
    expect(
      (await api.json('POST', '/api/auth/login', { username: 'amie', password: 'ancien-mot-de-passe' }))
        .status,
    ).toBe(401)
    expect(
      (await api.json('POST', '/api/auth/login', { username: 'amie', password: 'nouveau-mot-de-passe' }))
        .status,
    ).toBe(200)

    // Le lien a servi : il ne marche plus.
    expect((await api.request(`/api/auth/reset?code=${code}`)).status).toBe(404)
    expect((await api.json('POST', '/api/auth/reset', { code, password: 'encore-un-autre' })).status).toBe(
      403,
    )
  })

  it('débloque un compte bloqué après trop d’erreurs', async () => {
    const { api, resetFor } = await twoAccounts()
    for (let i = 0; i < MAX_FAILED_LOGINS; i++)
      await api.json('POST', '/api/auth/login', { username: 'amie', password: `faux-${i}` })
    const { code } = (await (await resetFor('amie')).json()) as InviteResponse
    await api.json('POST', '/api/auth/reset', { code, password: 'nouveau-mot-de-passe' })
    expect(
      (await api.json('POST', '/api/auth/login', { username: 'amie', password: 'nouveau-mot-de-passe' }))
        .status,
    ).toBe(200)
  })

  it('refuse un lien expiré, inventé, ou un mot de passe trop court', async () => {
    const { api, resetFor } = await twoAccounts()
    const { code } = (await (await resetFor('amie')).json()) as InviteResponse
    expect((await api.json('POST', '/api/auth/reset', { code, password: 'court' })).status).toBe(400)
    expect(
      (await api.json('POST', '/api/auth/reset', { code: 'AAAAA-BBBBB', password: 'nouveau-mot-de-passe' }))
        .status,
    ).toBe(403)
    api.sqlite.prepare('UPDATE password_reset SET expires_at = ?').run(Date.now() - 1000)
    expect(
      (await api.json('POST', '/api/auth/reset', { code, password: 'nouveau-mot-de-passe' })).status,
    ).toBe(403)
  })

  it('ne laisse créer un lien qu’à l’administrateur, pour un compte qui existe', async () => {
    const { member, resetFor } = await twoAccounts()
    expect((await resetFor('raphael', member)).status).toBe(403)
    expect((await resetFor('personne')).status).toBe(404)
  })
})
