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

## Connexion privée (ticket n°11)

La production est réservée aux comptes : identifiant et mot de passe. Le tout premier compte
créé dans l'app devient administrateur ; ensuite, on ne peut créer un compte qu'avec un code
d'invitation (Réglages → Invitations : à usage unique, valable 7 jours, partagé en lien).
Le mot de passe n'est jamais stocké (empreinte PBKDF2-SHA256 avec sel, `server/password.ts`).
Après 5 erreurs d'affilée, le compte attend 15 min, puis le double à chaque nouvelle erreur.
La session (cookie `HttpOnly`, `Secure`, `SameSite=Lax`) dure 6 mois et se prolonge à l'usage ;
la base n'en garde que l'empreinte, comme pour les codes d'invitation (`server/auth.ts`).

| Qui                    | Comment                                    | Droits                             |
| ---------------------- | ------------------------------------------ | ---------------------------------- |
| Les comptes            | Identifiant et mot de passe                | Tout, import compris               |
| Le script d'import     | `IMPORT_TOKEN`                             | `/api/import/*`, restauration      |
| Visiteurs du portfolio | Préversion, sans connexion (`PUBLIC_DEMO`) | Démo : photos de test, sans import |

Mot de passe oublié : l'administrateur envoie un lien (Réglages → Comptes, usage unique, 24 h),
qui débloque le compte et ferme ses sessions. Pour le compte administrateur lui-même, en secours,
changer le mot de passe ou débloquer le compte (le mot de passe se tape sans
s'afficher, et ferme les sessions ouvertes du compte) :

```bash
npm run account -- <identifiant> --prod
```

Sur l'ordinateur (`APP_ENV=local`), on est connecté d'office avec le compte `dev`.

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

## Import et export Lightroom depuis l'app (tickets n°14, 47 et 48)

Sur l'ordinateur, dans Chrome ou Edge : Réglages → Sur l'ordinateur.

- **Importer des photos** : on choisit le dossier des originaux ; l'app regroupe les paires
  CR3 + JPG, lit les métadonnées, réduit les images dans le navigateur (fils séparés, WebP
  2 560 px et 400 px), calcule netteté et empreinte comme le script Python (mêmes
  identifiants, même réduction de Pillow), puis envoie les nouvelles photos seulement
  (`src/lib/import/`). Les originaux ne sont ni modifiés ni envoyés.
- **Rafales et séries** : c'est le serveur qui regroupe les photos d'une même scène
  (`shared/groups.ts`) : même dossier, moins de 30 s entre deux photos, 2 minutes au plus par
  groupe. L'empreinte visuelle n'y suffit pas (un recadrage la change autant qu'une autre
  scène). Le regroupement se refait à chaque envoi, et sur toute la réserve à l'ouverture
  d'un import (`POST /api/import/regroup`), sans rien réimporter.
- **Exporter pour Lightroom** : un fichier `.xmp` par photo triée en RAW (étoiles, drapeau
  retenue ou rejetée `xmpDM:pick`, mots-clés sous « La Réserve »), écrit à côté des originaux
  après un aperçu, ou copié avec une sélection d'originaux, ou téléchargé en zip
  (`src/lib/lightroom/`). Un `.xmp` où Lightroom a écrit des réglages n'est jamais remplacé.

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
| `POST /api/import/catalog` | Import : met à jour la liste des sujets                                  |
| `GET /api/import/photos`   | Import : photos déjà en ligne                                            |
| `POST /api/import/photos`  | Import : crée ou met à jour 100 fiches au plus                           |
| `POST /api/import/regroup` | Import : recalcule les rafales et séries de toute la réserve             |
| `PUT /api/import/files/…`  | Import : envoie une image dans R2                                        |
| `POST /api/client-errors`  | Erreurs de l'app sur l'appareil, écrites dans le journal du serveur      |

Les routes `/api/import/*` acceptent un compte connecté (import depuis l'app) ou la clé du script.
La restauration d'une sauvegarde (`/api/import/restore/*`) reste réservée à la clé du script.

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

Hébergé sur **Cloudflare Workers** (Worker + fichiers statiques) :

| Environnement               | Worker               | Adresse                                          | Base D1           | Espace R2             |
| --------------------------- | -------------------- | ------------------------------------------------ | ----------------- | --------------------- |
| Production (branche `main`) | `la-reserve`         | Adresse donnée à part (privée)                   | `reserve-db`      | `reserve-photos`      |
| Préversion (démo)           | `la-reserve-preview` | https://la-reserve-preview.drebin235.workers.dev | `reserve-db-test` | `reserve-photos-test` |

**Production :** `main` est relié au dépôt GitHub (Workers Builds). Réglages dans Cloudflare
(Workers → la-reserve → Settings → Builds, onglet « Production ») :

| Réglage        | Valeur                |
| -------------- | --------------------- |
| Root directory | `app`                 |
| Build command  | `npm run build`       |
| Deploy command | `npx wrangler deploy` |

**Préversion (démo) :** mise en ligne depuis l'ordinateur, sur la branche de travail :
`npm run deploy:preview`. Dans l'onglet « Previews Base », « Builds for Preview branches » est
**coupé** : avec les « Previews » de Cloudflare, une branche ne peut être envoyée que vers le
Worker `la-reserve` lui-même (avec ses liaisons de production), jamais vers `la-reserve-preview`.
Ne pas le rallumer sans d'abord brancher « Previews Base » sur la base et les photos de test.

Déploiement manuel de la production possible : `npm run deploy` (avec l'accord de l'utilisateur).

### Garde-fou : rien ne part si les vérifications échouent

`npm run build` lance d'abord `npm run check` (typage, lint, tests), puis seulement `vite build`.
Comme Workers Builds, `npm run deploy` et `npm run deploy:preview` passent tous par `npm run build`,
une version dont un test échoue ne peut plus être déployée, ni en production ni sur la préversion :
le build s'arrête et Cloudflare garde la version d'avant. (Revue qualité, lot 1 : avant, Workers
Builds déployait `main` en parallèle de la CI GitHub, même quand elle échouait.)

Ce que la CI GitHub vérifie en plus (`.github/workflows/app-check.yml`) : que les migrations
correspondent au schéma (`db:check`). Pour la rendre bloquante elle aussi, on peut protéger `main`
dans GitHub (Settings → Branches → règle sur `main` : pull request obligatoire, contrôle
« App check » requis). C'est un réglage du compte GitHub, à faire par le propriétaire du dépôt.

## Suivi des erreurs

Cloudflare regroupe les erreurs dans **Issues** (tableau de bord → Workers → le Worker → Issues),
activé dans `wrangler.toml` pour la production et la préversion. Gratuit pendant sa bêta, sans
bibliothèque ni table en base. Le détail d'une erreur reste 7 jours.

| Erreur                                              | Comment elle arrive dans Issues                                        |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| Serveur (exception, réponse 5xx, `console.error`)   | Toute seule                                                            |
| App (écran « Oups », script, promesse sans `catch`) | `src/lib/errorReport.ts` → `POST /api/client-errors` → `console.error` |

- Hors connexion, les erreurs de l'app attendent sur l'appareil (10 au plus) et partent au retour
  du réseau ou au prochain lancement. Il faut être connecté à son compte pour qu'elles partent.
- Les erreurs attendues (pas de réseau, requête annulée, son refusé par l'iPhone) sont ignorées.
- Les paramètres des adresses sont retirés : ils peuvent contenir un code d'invitation ou de mot
  de passe. Aucun nom de compte n'est envoyé.
- Le champ `build` est le commit de l'app installée. Son code est compressé : pour retrouver la
  ligne d'origine, reconstruire ce commit avec `npx vite build --sourcemap`.
- **Être prévenu** : Issues → Automations (webhook, messagerie…). À régler dans Cloudflare.

## Garde-fou des coûts

Le compte Cloudflare est sur l'offre **Workers gratuite** : Workers, D1, Workers AI et les journaux
s'arrêtent à leur limite, sans facture. **R2 est le seul service facturé au-delà de son offre
gratuite**, partagée par tous les espaces du compte :

| Par mois            | Gratuit     | Ce qui empêche de dépasser                                                     |
| ------------------- | ----------- | ------------------------------------------------------------------------------ |
| Place               | 10 Go       | L'import s'arrête à `MAX_STORAGE_GB` (7 en production, 0,5 sur la démo)        |
| Écritures et listes | 1 million   | Réservées aux comptes et à la clé d'import : la démo publique ne peut que lire |
| Lectures            | 10 millions | 100 000 requêtes par jour au plus pour tout le compte (offre gratuite)         |

- Le code est dans `server/storageGuard.ts`. L'import refusé répond `507`.
- Les espaces ne sont jamais publics (`r2.dev` désactivé) : tout passe par le Worker, donc par sa
  limite de requêtes. **Ne pas activer l'accès public.**
- Passer à **Workers Paid** change tout : Workers, D1 et l'IA deviennent facturables. Revoir ce
  garde-fou avant.
- Dans la démo, « Ma roue » est donc gardée sur l'appareil, plus en ligne.

## Sauvegardes et restauration

Trois filets, du plus rapide au plus sûr :

| Filet                           | Où                                      | Fréquence                                                                             | Ce qu'il protège                                                  |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Time Travel de D1               | Cloudflare                              | Toujours actif, à la minute près : 7 jours (offre gratuite), 30 jours (offre payante) | Une erreur récente : mauvaise migration, données effacées         |
| Sauvegarde de la semaine        | R2 (`backups/`, 12 gardées)             | À l'ouverture de l'app, si la dernière a plus de 7 jours                              | Une erreur plus ancienne que Time Travel                          |
| Sauvegarde complète téléchargée | Hors de Cloudflare (iCloud, disque dur) | Une fois par mois : l'app le rappelle dans Réglages › Sauvegarde                      | La perte du compte Cloudflare ou une erreur qui touche base et R2 |

Les deux premiers restent chez Cloudflare, avec la base : seul le troisième respecte la règle
3-2-1 (trois copies, deux supports, une hors site).

### Revenir en arrière avec Time Travel

Destructif : la base est remplacée en place. À faire d'abord sur la préversion
(`reserve-db-test`, avec `--env preview`), et en production seulement avec l'accord de l'utilisateur.

```bash
# 1. Voir le point de restauration actuel (lecture seule)
npx wrangler d1 time-travel info reserve-db

# 2. Revenir à un moment précis (heure Unix en secondes, ou date RFC 3339)
npx wrangler d1 time-travel restore reserve-db --timestamp=2026-12-13T10:00:00Z
```

La commande affiche un « previous bookmark » : le noter, il permet d'annuler la restauration
(`npx wrangler d1 time-travel restore reserve-db --bookmark=<previous bookmark>`).

### Restaurer une sauvegarde complète

Le script d'import sait vider la base puis la remplir à partir d'un fichier de sauvegarde :
option `--restaurer` (voir `importer/`), qui passe par les routes `/api/import/restore/*`,
protégées par `IMPORT_TOKEN`. La base est d'abord vidée, puis
les lignes reviennent par paquets : si la connexion coupe au milieu, relancer la restauration
avec le même fichier.
