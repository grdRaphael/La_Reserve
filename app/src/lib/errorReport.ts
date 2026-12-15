import {
  CLIENT_ERROR_LIMITS,
  type ClientError,
  clientErrorSchema,
  MAX_CLIENT_ERRORS,
} from '../../shared/clientErrors'
import { ApiError } from './api'

/** Le commit de cette version de l'app, posé à la construction (en production aussi). */
declare const __BUILD__: string
const BUILD = typeof __BUILD__ === 'undefined' ? '' : __BUILD__

/**
 * Retire les paramètres des adresses : un lien d'invitation ou de mot de passe oublié contient un
 * code secret, un lien d'image sa signature. Ils ne doivent jamais arriver dans un journal.
 */
export function redactUrls(text: string): string {
  return text.replace(/(\/[^\s?#)]*)[?#][^\s):]*/g, '$1')
}

/**
 * Les erreurs attendues, inutiles à suivre : pas de réseau, requête annulée, son ou partage refusé
 * par l'iPhone, et réponses d'erreur de l'API (le serveur a déjà noté les siennes).
 */
export function isExpected(error: unknown): boolean {
  if (error instanceof ApiError) return true
  const { name, message } = describe(error)
  if (name === 'AbortError' || name === 'NotAllowedError') return true
  if (/^ResizeObserver loop/.test(message)) return true
  return (
    name === 'TypeError' &&
    /^(Load failed|Failed to fetch|NetworkError|The network connection was lost)/.test(message)
  )
}

function describe(error: unknown): { name: string; message: string; stack: string } {
  // Pas « instanceof Error » : une DOMException n'en est pas toujours une.
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { name, message, stack } = error as Partial<Error>
    return { name: String(name || 'Error'), message: String(message), stack: String(stack ?? '') }
  }
  return { name: 'Error', message: String(error), stack: '' }
}

export function toReport(
  error: unknown,
  source: ClientError['source'],
  components: string | null | undefined,
  now: number,
): ClientError {
  const { name, message, stack } = describe(error)
  const clean = (text: string, max: number) => redactUrls(text).slice(0, max)
  return {
    source,
    name: name.slice(0, CLIENT_ERROR_LIMITS.name),
    message: clean(message, CLIENT_ERROR_LIMITS.message),
    stack: clean(stack, CLIENT_ERROR_LIMITS.stack),
    ...(components && { components: clean(components, CLIENT_ERROR_LIMITS.stack) }),
    build: BUILD,
    at: now,
  }
}

export type ErrorReporterOptions = {
  /** Envoie les erreurs ; rend le code de la réponse. Lève une erreur sans réseau. */
  send: (errors: ClientError[]) => Promise<number>
  storage: Pick<Storage, 'getItem' | 'setItem'>
  key?: string
  now?: () => number
}

/**
 * Garde les erreurs sur l'appareil puis les envoie : un plantage hors connexion arrive au retour
 * du réseau ou au prochain lancement. Ne lève jamais d'erreur à son tour.
 */
export class ErrorReporter {
  private readonly options: Required<ErrorReporterOptions>
  /** Déjà notées depuis l'ouverture : une erreur en boucle ne compte qu'une fois. */
  private readonly seen = new Set<string>()
  private sending = false

  constructor(options: ErrorReporterOptions) {
    this.options = { key: 'reserve:errors', now: Date.now, ...options }
  }

  report(error: unknown, source: ClientError['source'], components?: string | null): void {
    try {
      if (isExpected(error)) return
      const entry = toReport(error, source, components, this.options.now())
      const signature = `${entry.name}|${entry.message}|${entry.stack.slice(0, 200)}`
      if (this.seen.has(signature) || this.seen.size >= MAX_CLIENT_ERRORS) return
      this.seen.add(signature)
      this.save([...this.load(), entry].slice(-MAX_CLIENT_ERRORS))
      void this.flush()
    } catch {
      // Le suivi des erreurs ne doit jamais gêner l'app.
    }
  }

  async flush(): Promise<void> {
    if (this.sending) return
    const waiting = this.load()
    if (waiting.length === 0) return
    this.sending = true
    let delivered = false
    try {
      const status = await this.options.send(waiting)
      // Pas connecté (401) ou serveur en panne (5xx) : on réessaiera. Sinon, le serveur a tranché.
      if (status !== 401 && status < 500) {
        const sent = new Set(waiting.map((entry) => JSON.stringify(entry)))
        this.save(this.load().filter((entry) => !sent.has(JSON.stringify(entry))))
        delivered = true
      }
    } catch {
      // Pas de réseau : les erreurs restent sur l'appareil.
    } finally {
      this.sending = false
    }
    // Une erreur a pu arriver pendant l'envoi.
    if (delivered && this.load().length > 0) await this.flush()
  }

  private load(): ClientError[] {
    try {
      const parsed: unknown = JSON.parse(this.options.storage.getItem(this.options.key) ?? '[]')
      if (!Array.isArray(parsed)) return []
      return parsed.flatMap((entry) => {
        const valid = clientErrorSchema.safeParse(entry)
        return valid.success ? [valid.data] : []
      })
    } catch {
      return []
    }
  }

  private save(entries: ClientError[]): void {
    this.options.storage.setItem(this.options.key, JSON.stringify(entries))
  }
}

let reporter: ErrorReporter | null = null

/** Note une erreur attrapée par l'app (écran planté, voir ErrorBoundary). */
export function reportError(error: unknown, source: ClientError['source'], components?: string | null) {
  reporter?.report(error, source, components)
}

/** Au démarrage : suit les erreurs que personne n'attrape, et envoie celles restées en attente. */
export function watchErrors() {
  let storage: Storage
  try {
    storage = window.localStorage
  } catch {
    return // Stockage bloqué (navigation privée stricte) : pas de suivi, l'app marche quand même.
  }
  const current = new ErrorReporter({
    storage,
    send: async (errors) => {
      const res = await fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ errors }),
        // L'envoi se termine même si on touche « Recharger » aussitôt.
        keepalive: true,
      })
      return res.status
    },
  })
  reporter = current
  window.addEventListener('error', (event) => current.report(event.error ?? event.message, 'script'))
  window.addEventListener('unhandledrejection', (event) => current.report(event.reason, 'promise'))
  window.addEventListener('online', () => void current.flush())
  void current.flush()
}
