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

## Connexion privée (Cloudflare Access, ticket n°11)

La production est réservée à deux comptes, qui se connectent avec un code reçu par e-mail
(Cloudflare Access). En plus, le Worker vérifie sur chaque appel à `/api` le jeton signé
qu'Access ajoute (`Cf-Access-Jwt-Assertion`) : signature, équipe, application, expiration.

| Qui                    | Comment                                    | Droits                             |
| ---------------------- | ------------------------------------------ | ---------------------------------- |
| Les deux comptes       | Code reçu par e-mail                       | Tout, import compris               |
| Le script d'import     | Jeton de service Access + `IMPORT_TOKEN`   | `/api/import/*` seulement          |
| Visiteurs du portfolio | Préversion, sans connexion (`PUBLIC_DEMO`) | Démo : photos de test, sans import |

| Variable             | Rôle                                                         |
| -------------------- | ------------------------------------------------------------ |
| `ACCESS_TEAM_DOMAIN` | Adresse de l'équipe, `https://<équipe>.cloudflareaccess.com` |
| `ACCESS_AUD`         | « Application Audience (AUD) tag » de l'application Access   |

Sans ces variables, l'API répond 503 en production (elle ne s'ouvre jamais seule), s'ouvre en
démo sur la préversion (`PUBLIC_DEMO = "true"`), et s'ouvre avec le compte `dev@localhost` en local.
Quand la session expire, l'app envoie la page sur `/api/login`, qui passe par l'écran du code
puis revient à l'accueil.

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

## API

Les formes des requêtes et des réponses sont partagées entre l'API et l'app dans
`shared/api.ts` (validées avec Zod côté serveur). La liste de départ des sujets est dans
`shared/catalog.ts`.

| Route                      | Rôle                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| `GET /api/photos/next`     | Prochaines photos à trier (`limit`, `after`), avec liens d'images signés |
| `GET /api/img/…`           | Une image de R2, seulement avec un lien signé encore valable             |
| `GET /api/tags`            | Sujets et tags visibles                                                  |
| `POST /api/tags`           | Créer un tag pendant le tri (renvoie l'existant s'il existe déjà)        |
| `POST /api/events`         | Gestes du tri ; un geste renvoyé deux fois n'est appliqué qu'une fois    |
| `GET /api/progress`        | Photos par état, sujets, paliers, tokens                                 |
| `POST /api/import/catalog` | Script d'import : met à jour la liste des sujets                         |
| `GET /api/import/photos`   | Script d'import : photos déjà en ligne                                   |
| `POST /api/import/photos`  | Script d'import : crée ou met à jour 100 fiches au plus                  |
| `PUT /api/import/files/…`  | Script d'import : envoie une image dans R2                               |

Secrets (dans `.dev.vars` en local, jamais dans le dépôt ; en ligne avec `wrangler secret put`) :

| Secret              | Rôle                                                      |
| ------------------- | --------------------------------------------------------- |
| `IMAGE_SIGNING_KEY` | Signe les liens vers les images (sans lui, pas de photos) |
| `IMPORT_TOKEN`      | Clé du script d'import (`Authorization: Bearer …`)        |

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
