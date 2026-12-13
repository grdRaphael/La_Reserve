import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Les tests tournent aussi dans la construction de Cloudflare (npm run build, revue qualité,
    // lot 1), sur une machine partagée : peu de fichiers à la fois, et plus de temps pour les
    // empreintes de mot de passe (PBKDF2), lentes quand le processeur est chargé.
    maxWorkers: 4,
    testTimeout: 30_000,
  },
})
