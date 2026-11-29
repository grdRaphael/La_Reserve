import { defineConfig } from 'drizzle-kit'

// Génère les migrations SQL depuis le schéma. Wrangler les applique ensuite sur D1.
export default defineConfig({
  dialect: 'sqlite',
  schema: './server/db/schema.ts',
  out: './migrations',
})
