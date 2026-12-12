# Script d'import de La Réserve

Prépare les photos du disque dur et les envoie dans l'app (ticket n°14).
**Les originaux ne sont jamais modifiés, déplacés ni supprimés** : le script ne fait que les lire.

## Ce qu'il fait, pour chaque photo

1. Regroupe la paire `.CR3` + `.JPG` (même nom, même dossier) en **une seule photo**.
2. Lit la date de prise de vue, les dimensions et le GPS (dans le JPG, ou dans les boîtes
   CMT1 à CMT4 où Canon range les métadonnées du CR3).
3. Crée une **version d'affichage** (2 560 px, WebP, ~0,4 Mo) et une **miniature** (400 px).
   Il part du JPG du boîtier ; un CR3 seul est décodé avec rawpy (LibRaw).
4. Mesure la **netteté** de la zone la plus nette et calcule une **empreinte visuelle**,
   gardée pour plus tard. Les **rafales et séries** sont regroupées par le serveur à la
   réception (même dossier, moins de 30 s d'écart) : le groupe calculé ici est ignoré.
5. Envoie les images, puis la fiche de la photo. Les sujets cités dans le nom du dossier
   (« Lions Zebra ») deviennent des suggestions dans l'app.

Il ne renvoie jamais une photo déjà en ligne : en cas de coupure, il suffit de le relancer.

## Utilisation sous Windows (son ordinateur)

1. Installer Python 3.13 depuis [python.org](https://www.python.org/downloads/) (une seule fois).
2. Copier `reserve-import.example.ini` en `reserve-import.ini` et y mettre la clé d'import.
3. Double-cliquer sur **`Importer les photos.bat`**, choisir le dossier des photos (par exemple `D:\`),
   lire le résumé et confirmer.

La première fois, le fichier installe les outils nécessaires (quelques minutes).

## Utilisation en ligne de commande

```bash
python -m reserve_import "D:\" --echantillon 200      # 200 photos au hasard, pour tester
python -m reserve_import "D:\" --essai essai-import   # tout préparer en local, sans rien envoyer
```

## Développement

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q          # tests (de fausses photos sont fabriquées)
.venv/bin/ruff check . && .venv/bin/ruff format --check .
REAL_SAMPLE="<dossier de vraies photos>" .venv/bin/python -m pytest -q   # en plus, sur de vraies photos
```

Les vraies photos ne vont **jamais** dans le dépôt ni sur une adresse publique : la connexion privée
(ticket n°11) doit être activée avant l'import réel.
