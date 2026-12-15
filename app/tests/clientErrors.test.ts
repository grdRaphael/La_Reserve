import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_LOGGED_PER_MINUTE } from '../server/routes/clientErrors'
import { CLIENT_ERROR_LIMITS, type ClientError, MAX_CLIENT_ERRORS } from '../shared/clientErrors'
import { ApiError } from '../src/lib/api'
import { ErrorReporter, isExpected, redactUrls, toReport } from '../src/lib/errorReport'
import { createTestApi } from './fake-cloudflare'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  }
}

const sample = (overrides: Partial<ClientError> = {}): ClientError => ({
  source: 'render',
  name: 'TypeError',
  message: 'x is undefined',
  stack: 'Fan@https://exemple.test/assets/index-abc.js:12:345',
  build: 'abc1234',
  at: 1_700_000_000_000,
  ...overrides,
})

describe('erreurs de l’app, côté appareil', () => {
  it('retire les paramètres des adresses, mais garde la ligne et la colonne', () => {
    expect(redactUrls('GET https://exemple.test/api/auth/reset?code=SECRET a échoué')).toBe(
      'GET https://exemple.test/api/auth/reset a échoué',
    )
    expect(redactUrls('/api/img/thumb/a.webp?exp=1&sig=SECRET')).toBe('/api/img/thumb/a.webp')
    expect(redactUrls('at f (https://exemple.test/a.js?v=2:10:5)')).toBe(
      'at f (https://exemple.test/a.js:10:5)',
    )
  })

  it('ignore les erreurs attendues, pas les vraies', () => {
    expect(isExpected(new TypeError('Load failed'))).toBe(true)
    expect(isExpected(new TypeError('Failed to fetch'))).toBe(true)
    expect(isExpected(new DOMException('annulé', 'AbortError'))).toBe(true)
    expect(isExpected(new ApiError(500))).toBe(true)
    expect(isExpected(new TypeError('x is undefined'))).toBe(false)
    expect(isExpected('texte lancé tel quel')).toBe(false)
  })

  it('coupe les textes trop longs', () => {
    const report = toReport(new Error('m'.repeat(9000)), 'script', 'c'.repeat(9000), 1)
    expect(report.message).toHaveLength(CLIENT_ERROR_LIMITS.message)
    expect(report.stack.length).toBeLessThanOrEqual(CLIENT_ERROR_LIMITS.stack)
    expect(report.components).toHaveLength(CLIENT_ERROR_LIMITS.stack)
  })

  it('envoie une erreur une seule fois, même si elle se répète', async () => {
    const send = vi.fn(async () => 204)
    const reporter = new ErrorReporter({ send, storage: memoryStorage() })
    const error = new Error('en boucle')
    for (let i = 0; i < 20; i += 1) reporter.report(error, 'script')
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    await reporter.flush()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('garde l’erreur sans réseau et l’envoie au lancement suivant', async () => {
    const storage = memoryStorage()
    const offline = new ErrorReporter({
      storage,
      send: async () => {
        throw new TypeError('Load failed')
      },
    })
    offline.report(new Error('dans la savane'), 'render')
    await offline.flush()

    const send = vi.fn(async (_errors: ClientError[]) => 204)
    const next = new ErrorReporter({ storage, send })
    await next.flush()
    expect(send.mock.calls[0]?.[0][0]?.message).toBe('dans la savane')
    await next.flush()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('réessaie si on n’est pas connecté ou si le serveur est en panne, pas s’il refuse', async () => {
    const storage = memoryStorage()
    let status = 401
    const send = vi.fn(async () => status)
    const reporter = new ErrorReporter({ storage, send })
    reporter.report(new Error('à garder'), 'script')
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    status = 503
    await vi.waitFor(async () => {
      await reporter.flush()
      expect(send).toHaveBeenCalledTimes(2)
    })
    status = 400
    await reporter.flush()
    await reporter.flush()
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('ne gêne jamais l’app, même si le stockage est plein', () => {
    const reporter = new ErrorReporter({
      send: async () => 204,
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceededError')
        },
      },
    })
    expect(() => reporter.report(new Error('x'), 'script')).not.toThrow()
  })
})

describe('POST /api/client-errors', () => {
  const logged = vi.spyOn(console, 'error')
  let minute = 0

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // Une nouvelle minute à chaque test : le compteur du garde-fou repart de zéro.
    minute += 1
    vi.setSystemTime(Date.now() + minute * 120_000)
    logged.mockReset().mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('écrit une vraie Error dans le journal, avec la pile de l’appareil', async () => {
    const { json } = createTestApi()
    const res = await json('POST', '/api/client-errors', { errors: [sample()] }, { 'User-Agent': 'iPhone' })
    expect(res.status).toBe(204)
    const [error, details] = logged.mock.calls[0] as [Error, Record<string, unknown>]
    expect(error).toBeInstanceOf(Error)
    expect(error.stack).toBe(
      'App TypeError: x is undefined\nFan@https://exemple.test/assets/index-abc.js:12:345',
    )
    expect(details).toMatchObject({ source: 'render', build: 'abc1234', device: 'iPhone' })
  })

  it('ne répète pas le message que Chrome met déjà dans la pile', async () => {
    const { json } = createTestApi()
    const stack = 'TypeError: x is undefined\n    at Fan (https://exemple.test/a.js:1:2)'
    await json('POST', '/api/client-errors', { errors: [sample({ stack })] })
    const [error] = logged.mock.calls[0] as [Error]
    expect(error.stack).toBe('App TypeError: x is undefined\n    at Fan (https://exemple.test/a.js:1:2)')
  })

  it('refuse un envoi trop gros ou mal formé', async () => {
    const { json } = createTestApi()
    const tooMany = Array.from({ length: MAX_CLIENT_ERRORS + 1 }, () => sample())
    expect((await json('POST', '/api/client-errors', { errors: tooMany })).status).toBe(400)
    const tooLong = sample({ message: 'm'.repeat(CLIENT_ERROR_LIMITS.message + 1) })
    expect((await json('POST', '/api/client-errors', { errors: [tooLong] })).status).toBe(400)
    expect(logged).not.toHaveBeenCalled()
  })

  it('demande un compte en production', async () => {
    const { json } = createTestApi({ APP_ENV: 'production' })
    expect((await json('POST', '/api/client-errors', { errors: [sample()] })).status).toBe(401)
    expect(logged).not.toHaveBeenCalled()
  })

  it('limite ce qui est écrit par minute', async () => {
    const { json } = createTestApi()
    const errors = Array.from({ length: MAX_CLIENT_ERRORS }, () => sample())
    for (let i = 0; i < 5; i += 1) await json('POST', '/api/client-errors', { errors })
    expect(logged).toHaveBeenCalledTimes(MAX_LOGGED_PER_MINUTE)
  })
})
