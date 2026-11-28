# La Réserve

App-jeu pour trier des milliers de photos de voyage en Afrique comme on joue : tags en un tap, feux d'artifice, réserve animale qui grandit, jusqu'à une sélection prête pour l'exposition et des posts Instagram complets.

Le cadrage, les décisions et le backlog sont suivis dans Notion. Tout le code est généré par IA.

## Contenu du dépôt

| Dossier | Contenu | État |
| --- | --- | --- |
| [`app/`](app/) | La vraie application (PWA + API + base de données) | En construction (ticket n°10 : mise en place) |
| [`spike-reserve/`](spike-reserve/) | Prototype jetable (ticket n°7) : tester la fluidité d'une PWA sur iPhone avec des photos stockées dans Cloudflare R2 | Terminé, validé sur iPhone en Wi-Fi et en 4G |

## Stack retenue

React + TypeScript + Vite (PWA) · Cloudflare Workers (API + fichiers statiques), D1, R2 et Access · script d'import en Python.

## Règles du dépôt

- **Aucune photo** dans le dépôt (ni de test, ni réelle) : elles vivent sur le disque dur et dans R2.
- **Aucun secret** : les jetons vont dans `.dev.vars` (local) ou dans les secrets Cloudflare, jamais dans Git.
- Messages de commit en anglais, à l'impératif présent, au format « type(scope): description » (`feat`, `fix`, `docs`, `chore`…).
