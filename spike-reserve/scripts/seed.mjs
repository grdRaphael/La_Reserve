/**
 * Envoie les photos de test dans R2 via l'API, puis écrit l'index (index.json).
 *
 * Usage :
 *   SEED_URL=http://localhost:8788 ADMIN_TOKEN=... node scripts/seed.mjs [dossier]
 * En ligne : SEED_URL=https://<projet>.pages.dev ADMIN_TOKEN=<secret> node scripts/seed.mjs
 */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const baseUrl = process.env.SEED_URL ?? 'http://localhost:8788'
const token = process.env.ADMIN_TOKEN
const dir = process.argv[2] ?? 'test-photos'
const CONCURRENCY = 8

if (!token) {
  console.error('ADMIN_TOKEN manquant (voir .dev.vars en local, ou le secret du projet en ligne).')
  process.exit(1)
}

async function put(key, body, contentType) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${baseUrl}/api/upload/${key}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType },
        body,
      })
      if (res.ok) return
      throw new Error(`${res.status} ${await res.text()}`)
    } catch (err) {
      if (attempt === 3) throw new Error(`Échec pour ${key} : ${err.message}`)
      await new Promise((r) => setTimeout(r, 500 * attempt))
    }
  }
}

const files = (await readdir(dir)).filter((f) => f.endsWith('.webp')).sort()
if (files.length === 0) {
  console.error(`Aucune photo .webp dans ${dir}/ (lancer d'abord npm run photos:generate).`)
  process.exit(1)
}

console.log(`Envoi de ${files.length} photos vers ${baseUrl}…`)
const started = Date.now()
let done = 0
let next = 0

async function worker() {
  while (next < files.length) {
    const file = files[next++]
    await put(`photos/${file}`, await readFile(path.join(dir, file)), 'image/webp')
    done++
    if (done % 100 === 0 || done === files.length) {
      process.stdout.write(`\r  ${done}/${files.length}`)
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker))
await put('index.json', JSON.stringify({ keys: files.map((f) => `photos/${f}`) }), 'application/json')
console.log(`\nTerminé en ${Math.round((Date.now() - started) / 1000)} s. Index écrit (${files.length} photos).`)
