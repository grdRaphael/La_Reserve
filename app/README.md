# La Réserve — l'application

App web (PWA) pour trier les photos du voyage en Afrique du Sud comme on joue.

## Stack

| Rôle            | Techno                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------- |
| App             | React + TypeScript (strict) + Vite, PWA (vite-plugin-pwa)                                 |
| API             | Hono dans un Cloudflare Worker (`server/worker.ts` → `server/app.ts`)                     |
| Base de données | Cloudflare D1 (binding `DB`)                                                              |
| Photos          | Cloudflare R2, espace privé (binding `PHOTOS`)                                            |
| Qualité         | Biome (lint + format), Vitest (tests), GitHub Actions (`.github/workflows/app-check.yml`) |

## Dossiers

| Dossier   | Contenu                                                    |
| --------- | ---------------------------------------------------------- |
| `src/`    | L'app React                                                |
| `server/` | L'API (Hono), le point d'entrée du Worker et le type `Env` |
| `shared/` | Types partagés entre l'app et l'API                        |
| `tests/`  | Tests Vitest                                               |

## Environnements

| Environnement | Quand                      | Base D1                              | Espace R2             |
| ------------- | -------------------------- | ------------------------------------ | --------------------- |
| Production    | Branche `main`             | `reserve-db`                         | `reserve-photos`      |
| Préversion    | Toutes les autres branches | `reserve-db-test`                    | `reserve-photos-test` |
| Local         | `npm run preview:cf`       | Simulée sur le disque (`.wrangler/`) | Simulé sur le disque  |

En local, `.dev.vars` (non versionné) contient `APP_ENV=local`.

## Connexion privée (Cloudflare Access)

L'app et l'API sont protégées par Cloudflare Access : seules les adresses e-mail autorisées
entrent, avec un code reçu par e-mail. En plus, le Worker vérifie sur chaque appel à `/api`
le jeton signé qu'Access ajoute (en-tête `Cf-Access-Jwt-Assertion`) : sans réglage valide,
l'API reste fermée.

| Variable             | Rôle                                                      |
| -------------------- | --------------------------------------------------------- |
| `ACCESS_TEAM_DOMAIN` | Adresse de l'équipe, `https://<équipe>.cloudflareaccess.com` |
| `ACCESS_AUD`         | « Application Audience (AUD) tag » de l'application Access |

En local (`APP_ENV=local` sans ces variables), la vérification est sautée et l'API répond
avec le compte `dev@localhost`.

Quand la session expire, l'API renvoie une redirection vers Access : l'app envoie alors la
page sur `/api/login`, qui passe par l'écran de connexion puis revient à l'accueil.

## Commandes

```bash
npm install
npm run preview:cf     # site + API en local sur http://localhost:8789
npm run check          # typecheck + lint + tests (à lancer avant chaque commit)
npm run lint:fix       # corrige le format automatiquement
```

`GET /api/health` vérifie que l'API, la base et l'espace photos répondent.

## Déploiement

Hébergé sur **Cloudflare Workers** (Worker + fichiers statiques), relié au dépôt GitHub (Workers Builds) :

| Environnement                | Worker               | Adresse                                          | Base D1           | Espace R2             |
| ---------------------------- | -------------------- | ------------------------------------------------ | ----------------- | --------------------- |
| Production (branche `main`)  | `la-reserve`         | https://la-reserve.drebin235.workers.dev         | `reserve-db`      | `reserve-photos`      |
| Préversion (autres branches) | `la-reserve-preview` | https://la-reserve-preview.drebin235.workers.dev | `reserve-db-test` | `reserve-photos-test` |

Réglages du build dans Cloudflare (Workers → la-reserve → Settings → Build) :

| Réglage                              | Valeur                              |
| ------------------------------------ | ----------------------------------- |
| Root directory                       | `app`                               |
| Build command                        | `npm run build`                     |
| Deploy command                       | `npx wrangler deploy`               |
| Non-production branch deploy command | `npx wrangler deploy --env preview` |
| Variable de build                    | `NODE_VERSION` = `22`               |

Déploiement manuel possible : `npm run deploy` (production) ou `npm run deploy:preview` (préversion).
