import { keyFromParams, type Env } from '../../shared/types'

/**
 * GET /img/<clé>
 * Sert une photo depuis R2. L'espace R2 reste privé : les photos ne passent que par ici.
 * Dans la vraie app, cette route sera protégée par Cloudflare Access.
 */
export const onRequestGet: PagesFunction<Env, 'key'> = async ({ request, env, params }) => {
  const key = keyFromParams(params.key)
  if (!key || key === 'index.json') return new Response('Not found', { status: 404 })

  const object = await env.PHOTOS.get(key, { onlyIf: request.headers })
  if (!object) return new Response('Not found', { status: 404 })

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('etag', object.httpEtag)
  // Une photo ne change jamais : le navigateur peut la garder un an.
  headers.set('Cache-Control', 'private, max-age=31536000, immutable')

  if (!('body' in object) || !object.body) return new Response(null, { status: 304, headers })
  return new Response(object.body, { headers })
}
