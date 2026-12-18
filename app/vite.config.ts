import { execSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Le numéro de version montré pendant le développement : « v0. » puis le nombre de commits sur
 * 4 chiffres (v0.0107), qui monte à chaque mise en ligne (demande du 11/12) ; « + » s'il reste
 * des changements non enregistrés. Rien en production : ni par `npm run deploy` (HIDE_VERSION), ni
 * par Cloudflare (Workers Builds pose WORKERS_CI ; il ne construit que la production).
 */
function version(): string {
  if (process.env.HIDE_VERSION || process.env.WORKERS_CI) return ''
  try {
    const git = (args: string) => execSync(`git ${args}`, { encoding: 'utf8' }).trim()
    return `v0.${git('rev-list --count HEAD').padStart(4, '0')}${git('status --porcelain --untracked-files=no') ? '+' : ''}`
  } catch {
    return 'v?'
  }
}

/**
 * Le commit construit, joint aux erreurs envoyées par l'app (voir src/lib/errorReport.ts). Jamais
 * montré à l'écran, donc gardé en production.
 */
function build(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) ?? ''
  }
}

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version()), __BUILD__: JSON.stringify(build()) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'La Réserve',
        short_name: 'Réserve',
        description: 'Trier ses photos de voyage comme on joue',
        lang: 'fr',
        display: 'standalone',
        // « any » : l'app installée peut tourner, pour voir les photos en grand à l'horizontale.
        orientation: 'any',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // Les données de l'API ne sont jamais servies depuis le cache de l'app.
        navigateFallbackDenylist: [/^\/api\//, /^\/cdn-cgi\//],
        // Le code de l'accueil des îles reste hors du cache : seul le compte admin peut le charger.
        globIgnores: ['**/prive-*'],
        runtimeCaching: [
          {
            // Icônes Fluent 3D (retour du 06/12) : téléchargées une fois, puis gardées.
            urlPattern: ({ url }) =>
              url.hostname === 'cdn.jsdelivr.net' &&
              url.pathname.startsWith('/npm/@lobehub/fluent-emoji-3d@'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'icones-3d',
              expiration: { maxEntries: 600, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Miniatures : gardées sur le téléphone (galeries, retour en arrière).
            // ignoreSearch : le lien signé change chaque jour, mais l'image reste la même.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/img/thumb/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'miniatures',
              matchOptions: { ignoreSearch: true },
              expiration: { maxEntries: 2000, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Photos en grand : les dernières vues restent disponibles (annuler, revenir).
            urlPattern: ({ url }) => url.pathname.startsWith('/api/img/display/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos',
              matchOptions: { ignoreSearch: true },
              expiration: { maxEntries: 60, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
})
