/**
 * Envoie les illustrations de l'accueil des îles (ticket n°78) dans l'espace R2, sous « prive/iles/ ».
 * Elles ne sont jamais dans le dépôt public : elles restent dans app/private/iles/ (ignoré par Git),
 * et l'app ne les sert qu'au compte admin (voir server/routes/islands.ts).
 *
 *   npm run island-art -- --local   (l'ordinateur)
 *   npm run island-art -- --prod    (la vraie production : seulement avec l'accord du propriétaire du projet)
 */
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ISLAND_ART_NAME, ISLAND_ART_PREFIX } from '../server/islands'

const TARGETS = {
  '--local': ['reserve-photos', '--local'],
  '--prod': ['reserve-photos', '--remote'],
} as const

const flag = process.argv.slice(2).find((arg): arg is keyof typeof TARGETS => arg in TARGETS)
if (!flag) {
  console.error('Usage : npm run island-art -- --local | --prod')
  process.exit(1)
}
const [bucket, where] = TARGETS[flag]
const folder = join(import.meta.dirname, '..', 'private', 'iles')
const files = readdirSync(folder).filter((name) => ISLAND_ART_NAME.test(name))
for (const name of files) {
  const type = name.endsWith('.svg') ? 'image/svg+xml' : 'image/webp'
  const result = spawnSync(
    'npx',
    [
      'wrangler',
      'r2',
      'object',
      'put',
      `${bucket}/${ISLAND_ART_PREFIX}${name}`,
      '--file',
      join(folder, name),
      '--content-type',
      type,
      where,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  if (result.status !== 0) process.exit(result.status ?? 1)
  console.log(`✓ ${name}`)
}
console.log(`${files.length} illustrations envoyées (${flag.slice(2)}).`)
