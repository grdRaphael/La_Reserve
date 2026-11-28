import { handle } from 'hono/cloudflare-pages'
import { app } from '../../server/app'

// Toutes les requêtes /api/* sont confiées à l'application Hono.
export const onRequest = handle(app)
