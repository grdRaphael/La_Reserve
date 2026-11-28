# La Réserve — l'application

App web (PWA) pour trier les photos du voyage en Afrique du Sud comme on joue.

## Stack

| Rôle            | Techno                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------- |
| App             | React + TypeScript (strict) + Vite, PWA (vite-plugin-pwa)                                 |
| API             | Hono sur Cloudflare Pages Functions (`functions/api/[[route]].ts` → `server/app.ts`)      |
| Base de données | Cloudflare D1 (binding `DB`)                                                              |
| Photos          | Cloudflare R2, espace privé (binding `PHOTOS`)                                            |
| Qualité         | Biome (lint + format), Vitest (tests), GitHub Actions (`.github/workflows/app-check.yml`) |

## Dossiers

| Dossier      | Contenu                                                            |
| ------------ | ------------------------------------------------------------------ |
| `src/`       | L'app React                                                        |
| `server/`    | L'API (Hono) et le type `Env` des ressources Cloudflare            |
| `functions/` | Point d'entrée Cloudflare Pages Functions, qui délègue à `server/` |
| `shared/`    | Types partagés entre l'app et l'API                                |
| `tests/`     | Tests Vitest                                                       |

## Environnements

| Environnement | Quand                      | Base D1                              | Espace R2             |
| ------------- | -------------------------- | ------------------------------------ | --------------------- |
| Production    | Branche `main`             | `reserve-db`                         | `reserve-photos`      |
| Préversion    | Toutes les autres branches | `reserve-db-test`                    | `reserve-photos-test` |
| Local         | `npm run preview:cf`       | Simulée sur le disque (`.wrangler/`) | Simulé sur le disque  |

En local, `.dev.vars` (non versionné) contient `APP_ENV=local`.

## Commandes

```bash
npm install
npm run preview:cf     # site + API en local sur http://localhost:8789
npm run check          # typecheck + lint + tests (à lancer avant chaque commit)
npm run lint:fix       # corrige le format automatiquement
```

`GET /api/health` vérifie que l'API, la base et l'espace photos répondent.

## Déploiement

Cloudflare Pages est relié au dépôt GitHub : chaque push sur `main` met la production à jour, chaque autre branche crée une préversion.
Réglages du projet Pages : dossier racine `app`, commande de build `npm run build`, dossier de sortie `dist`.
