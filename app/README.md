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

## Base de données (D1 + Drizzle)

Le schéma est décrit en TypeScript dans `server/db/schema.ts`. Drizzle en déduit les
migrations SQL, rangées et versionnées dans `migrations/`. Wrangler les applique sur D1.

| Table              | Contenu                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `photo`            | Une photo : fichiers R2, date, GPS, netteté, rang tiré au hasard, état du tri, catégorie, coup de cœur |
| `tag`              | Sujets (lion…), défauts (flou, barrière…), ambiances et tags libres                                    |
| `photo_tag`        | Les tags posés sur chaque photo                                                                        |
| `photo_suggestion` | Les sujets proposés (nom de dossier, IA), jamais posés d'office                                        |
| `photo_usage`      | Expo, Insta, Archive : proposé par les règles ou forcé à la main                                       |
| `progress`         | Dernier palier fêté par sujet (le nombre de photos se calcule)                                         |
| `game_state`       | Les tokens (une seule ligne)                                                                           |
| `event`            | Le journal de chaque geste : annuler, statistiques, envois hors connexion                              |

Pour changer la base :

1. Modifier `server/db/schema.ts`.
2. `npm run db:generate` écrit la nouvelle migration (ne jamais modifier une migration déjà appliquée).
3. `npm run db:migrate:local`, puis `db:migrate:preview` et `db:migrate:prod` **avant** de déployer le code qui s'en sert.

La vérification GitHub (`npm run db:check`) échoue si le schéma a changé sans migration.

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
