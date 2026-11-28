# Réserve — spike (ticket n°7)

Prototype **jetable** pour vérifier qu'une app web (PWA) reste fluide sur iPhone avec des photos
stockées dans Cloudflare R2 : swipe, feu d'artifice, son, préchargement, et mesures affichées à l'écran.

Stack : React + TypeScript + Vite (PWA) · Cloudflare Pages + Pages Functions · R2.

## Ce que contient le projet

| Dossier / fichier | Rôle |
| --- | --- |
| `src/` | L'app : écran de tri, swipe (Motion), feu d'artifice (canvas-confetti), sons (Web Audio), mesures |
| `functions/api/photos.ts` | `GET /api/photos?count=20` : lot de photos tirées au hasard |
| `functions/img/[[key]].ts` | `GET /img/<clé>` : sert une photo depuis R2 (l'espace R2 reste privé) |
| `functions/api/upload/[[key]].ts` | `PUT /api/upload/<clé>` : envoi des photos de test (protégé par `ADMIN_TOKEN`) |
| `scripts/generate_photos.py` | Génère des photos de test synthétiques (2 560 px, WebP, ~0,9 Mo) |
| `scripts/seed.mjs` | Envoie les photos de test dans R2 et écrit l'index |

## En local (sur l'ordinateur)

```bash
npm install
npm run photos:generate          # 2 000 photos de test dans test-photos/ (~1,7 Go, ~10 min)
npm run preview:cf               # site + API sur http://localhost:8788 (R2 simulé en local)
# dans un autre terminal :
ADMIN_TOKEN=$(grep ADMIN_TOKEN .dev.vars | cut -d= -f2) npm run photos:seed
```

Le fichier `.dev.vars` (non versionné) contient le jeton local `ADMIN_TOKEN`.

## En ligne (pour tester sur l'iPhone)

Il faut un compte Cloudflare (gratuit). Ensuite :

```bash
npx wrangler login                                   # ouvre le navigateur pour se connecter
npx wrangler r2 bucket create reserve-spike-photos   # crée l'espace photos (privé)
npx wrangler pages project create reserve-spike --production-branch main
npm run deploy                                       # construit et met en ligne
npx wrangler pages secret put ADMIN_TOKEN --project-name reserve-spike   # coller un jeton secret
npm run deploy                                       # redéployer pour prendre le secret en compte
SEED_URL=https://reserve-spike.pages.dev ADMIN_TOKEN=<le même jeton> npm run photos:seed
```

Puis sur l'iPhone : ouvrir l'adresse dans Safari → Partager → « Sur l'écran d'accueil ».

Déjà en ligne : **https://reserve-spike.pages.dev** (déployé le 28/11/2026, 2 000 photos synthétiques).
Le jeton de production est gardé localement dans `.prod.vars` (non versionné) :

```bash
SEED_URL=https://reserve-spike.pages.dev ADMIN_TOKEN=$(grep ADMIN_TOKEN .prod.vars | cut -d= -f2) npm run photos:seed
```

⚠️ Le site en ligne est public : **ne jamais y envoyer les vraies photos** tant que la connexion privée (Cloudflare Access) n'est pas en place.

## Ce qu'on mesure (bouton 📊)

- **Affichage** : temps entre l'action (tap ou swipe) et la photo suivante à l'écran. Objectif : < 100 ms en Wi-Fi, < 300 ms en 4G.
- **Photos déjà préchargées** : part des photos prêtes avant d'être demandées. Objectif : > 90 %.
- **Pire image après une action** : la saccade la plus longue pendant l'animation. Fluide si < 33 ms, idéal < 17 ms.
- **API** : temps de réponse de `/api/photos`.

Le bouton « Copier les mesures » produit un rapport JSON à coller dans le ticket Notion n°7.

## Limites connues (c'est un spike)

- Pas de connexion privée : l'adresse en ligne est publique (les photos sont synthétiques, sans risque).
- Pas de base de données : le tirage aléatoire se fait dans un index JSON. Dans la vraie app : D1.
- Les photos de test sont synthétiques : à refaire avec le vrai échantillon de l'amie.
