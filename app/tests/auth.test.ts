import { describe, expect, it } from 'vitest'
import { SESSION_COOKIE, SESSION_MS, sha256 } from '../server/auth'
import { hashPassword } from '../server/password'
import { lockDuration, MAX_FAILED_LOGINS } from '../server/routes/auth'
import type { LoginError, MeResponse } from '../shared/me'
import { createTestApi } from './fake-cloudflare'

const PASSWORD = 'un-long-mot-de-passe'

/** L'API réglée comme en production, avec un compte « julie ». */
async function productionApi() {
  const api = createTestApi({ APP_ENV: 'production' })
  // Peu d'itérations dans les tests : le calcul est le même, en plus rapide.
  const { hash, salt, iterations } = await hashPassword(PASSWORD, 1000)
  api.sqlite
    .prepare(
      'INSERT INTO account (id, username, password_hash, password_salt, password_iterations) VALUES (?, ?, ?, ?, ?)',
    )
    .run('acc-1', 'julie', hash, salt, iterations)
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
    const res = await api.login('Julie ', PASSWORD)
    expect(res.status).toBe(200)
    const header = res.headers.get('Set-Cookie') ?? ''
    expect(header).toContain('HttpOnly')
    expect(header).toContain('Secure')
    expect(header).toContain('SameSite=Lax')

    const me = await api.request('/api/me', { headers: { Cookie: sessionCookie(res) } })
    expect((await me.json()) as MeResponse).toEqual({ username: 'julie', canImport: true, demo: false })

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
    const wrong = await api.login('julie', 'pas-le-bon')
    const unknown = await api.login('personne', PASSWORD)
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await wrong.json()).toEqual(await unknown.json())
    expect(wrong.headers.get('Set-Cookie')).toBeNull()
  })

  it('bloque le compte après 5 erreurs, même avec le bon mot de passe ensuite', async () => {
    const api = await productionApi()
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) await api.login('julie', `faux-${i}`)
    const res = await api.login('julie', PASSWORD)
    expect(res.status).toBe(429)
    const body = (await res.json()) as LoginError
    expect(body.retryAfter).toBeGreaterThan(14 * 60)
    expect(lockDuration(MAX_FAILED_LOGINS)).toBe(15 * 60 * 1000)
    expect(lockDuration(MAX_FAILED_LOGINS + 1)).toBe(30 * 60 * 1000)
    expect(lockDuration(50)).toBe(24 * 60 * 60 * 1000)
  })

  it('remet le compteur à zéro après une bonne connexion', async () => {
    const api = await productionApi()
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) await api.login('julie', `faux-${i}`)
    expect((await api.login('julie', PASSWORD)).status).toBe(200)
    const row = api.sqlite.prepare('SELECT failed_logins FROM account').get() as { failed_logins: number }
    expect(row.failed_logins).toBe(0)
  })

  it('refuse un cookie inventé ou une session expirée', async () => {
    const api = await productionApi()
    const fake = await api.request('/api/me', { headers: { Cookie: `${SESSION_COOKIE}=invente` } })
    expect(fake.status).toBe(401)

    const cookie = sessionCookie(await api.login('julie', PASSWORD))
    api.sqlite.prepare('UPDATE session SET expires_at = ?').run(Date.now() - 1000)
    expect((await api.request('/api/me', { headers: { Cookie: cookie } })).status).toBe(401)
  })

  it('prolonge la session quand on revient après plus d’un jour', async () => {
    const api = await productionApi()
    const cookie = sessionCookie(await api.login('julie', PASSWORD))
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
    const cookie = sessionCookie(await api.login('julie', PASSWORD))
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

  it('ouvre la démonstration sur la préversion, sans import', async () => {
    const api = createTestApi({ APP_ENV: 'preview', PUBLIC_DEMO: 'true' })
    const me = await api.request('/api/me')
    expect((await me.json()) as MeResponse).toEqual({ username: null, canImport: false, demo: true })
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
    expect((await res.json()) as MeResponse).toEqual({ username: 'dev', canImport: true, demo: false })
  })
})
