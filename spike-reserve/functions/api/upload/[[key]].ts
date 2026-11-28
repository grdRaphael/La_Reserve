import { keyFromParams, type Env } from '../../../shared/types'

/**
 * PUT /api/upload/<clé>
 * Utilisé uniquement par le script de seed pour envoyer les photos de test dans R2.
 * Exige l'en-tête "Authorization: Bearer <ADMIN_TOKEN>".
 */
export const onRequestPut: PagesFunction<Env, 'key'> = async ({ request, env, params }) => {
  if (!env.ADMIN_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.ADMIN_TOKEN}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const key = keyFromParams(params.key)
  if (!key) return new Response('Bad key', { status: 400 })

  const contentType = request.headers.get('Content-Type') ?? 'application/octet-stream'
  await env.PHOTOS.put(key, request.body, { httpMetadata: { contentType } })
  return Response.json({ ok: true, key })
}
