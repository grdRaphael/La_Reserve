"""Lancement du script : choix du dossier, résumé, confirmation, envoi avec barre de progression."""

from __future__ import annotations

import argparse
import configparser
import json
import sys
from datetime import datetime
from pathlib import Path

from tqdm import tqdm

from .api import ApiClient, ApiConfig, ApiError
from .pipeline import Report, choose, run_import
from .scan import SourcePhoto, scan

HOME = Path(__file__).resolve().parent.parent
CONFIG_FILE = HOME / "reserve-import.ini"
#: Poids moyen mesuré d'une photo en ligne (version d'affichage + miniature).
AVERAGE_MB = 0.45


def load_config(path: Path = CONFIG_FILE) -> ApiConfig:
    if not path.exists():
        sys.exit(
            f"Fichier de réglages introuvable : {path}\n"
            "Copie « reserve-import.example.ini » en « reserve-import.ini » et remplis-le."
        )
    parser = configparser.ConfigParser()
    parser.read(path, encoding="utf-8")
    server = parser["serveur"]
    access = parser["access"] if parser.has_section("access") else {}
    return ApiConfig(
        url=server["adresse"].strip(),
        token=server["cle"].strip(),
        access_client_id=(access.get("client_id") or "").strip() or None,
        access_client_secret=(access.get("client_secret") or "").strip() or None,
    )


def pick_folder() -> Path | None:
    """Fenêtre de choix du dossier (pour un lancement par double-clic)."""
    try:
        import tkinter
        from tkinter import filedialog
    except ImportError:
        return None
    root = tkinter.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    chosen = filedialog.askdirectory(title="Choisis le dossier des photos du voyage (ex. D:\\)")
    root.destroy()
    return Path(chosen) if chosen else None


class DryRunUploader:
    """Mode « essai » : écrit tout dans un dossier local au lieu de l'envoyer."""

    def __init__(self, out: Path):
        self.out = out
        self.records: list[dict] = []

    def put_file(self, key: str, data: bytes, content_type: str = "image/webp") -> None:
        target = self.out / key
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def register(self, records: list[dict]) -> dict:
        self.records.extend(records)
        (self.out / "fiches.json").write_text(json.dumps(self.records, indent=2, ensure_ascii=False), "utf-8")
        return {"created": len(records), "updated": 0}


def write_log(report: Report, root: Path) -> Path | None:
    if not report.errors:
        return None
    log = HOME / f"import-{datetime.now():%Y-%m-%d-%H%M}.log"
    lines = [f"Import depuis {root}", f"{len(report.errors)} photo(s) non envoyée(s) :", ""]
    lines += [f"- {path}\n  {error}" for path, error in report.errors]
    log.write_text("\n".join(lines), encoding="utf-8")
    return log


def confirm(question: str) -> bool:
    answer = input(f"{question} [O/n] ").strip().lower()
    return answer in ("", "o", "oui", "y", "yes")


def restore_command(path: Path, settings: Path, yes: bool) -> int:
    """Restaure une sauvegarde après une confirmation explicite."""
    from .restore import read_backup, restore

    try:
        backup = read_backup(path)
    except (OSError, ValueError) as err:
        print(f"Sauvegarde illisible : {err}")
        return 1
    photos = len(backup["tables"].get("photo", []))
    print(f"Sauvegarde du {backup.get('createdAt', '?')} : {photos} photos.")
    print("ATTENTION : toutes les données en ligne (tri, tags, progression) seront remplacées.")
    if not yes and input("Tape RESTAURER pour confirmer : ").strip() != "RESTAURER":
        print("Rien n'a été changé.")
        return 0
    client = ApiClient(load_config(settings))
    try:
        counts = restore(client, backup, on_progress=lambda table, n: print(f"  {table} : {n} lignes"))
    except ApiError as err:
        print(f"La restauration a échoué : {err}")
        return 1
    print(f"Restauration terminée ({sum(counts.values())} lignes).")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="reserve-import",
        description=(
            "Prépare les photos du disque dur et les envoie dans La Réserve. Les originaux ne sont jamais modifiés."
        ),
    )
    parser.add_argument("dossier", nargs="?", type=Path, help="dossier des photos (sinon, une fenêtre s'ouvre)")
    parser.add_argument("--echantillon", type=int, metavar="N", help="n'envoyer que N photos tirées au hasard")
    parser.add_argument("--essai", type=Path, metavar="DOSSIER", help="tout préparer dans DOSSIER, sans rien envoyer")
    parser.add_argument("--oui", action="store_true", help="ne pas demander de confirmation")
    parser.add_argument("--processus", type=int, help="nombre de photos préparées en parallèle")
    parser.add_argument(
        "--restaurer",
        type=Path,
        metavar="SAUVEGARDE",
        help="remplacer toutes les données en ligne par cette sauvegarde (.json ou .json.gz)",
    )
    parser.add_argument(
        "--reglages", type=Path, default=CONFIG_FILE, metavar="FICHIER", help="fichier de réglages à utiliser"
    )
    args = parser.parse_args(argv)

    if args.restaurer:
        return restore_command(args.restaurer, args.reglages, args.oui)

    root = args.dossier or pick_folder()
    if not root or not root.is_dir():
        print("Aucun dossier choisi.")
        return 1

    print(f"Recherche des photos dans {root}…")
    photos: list[SourcePhoto] = scan(root)
    pairs = sum(1 for p in photos if p.source_format == "CR3+JPG")
    print(f"{len(photos)} photos trouvées ({pairs} paires CR3 + JPG).")

    if args.essai:
        uploader = DryRunUploader(args.essai)
        known: dict[str, dict] = {}
        print(f"Mode essai : rien n'est envoyé, tout est écrit dans {args.essai}.")
    else:
        client = ApiClient(load_config(args.reglages))
        try:
            subjects = client.update_catalog()
            known = client.known_photos()
        except ApiError as err:
            print(f"Connexion impossible au serveur : {err}")
            return 1
        print(f"Liste des sujets à jour ({subjects} sujets). Déjà en ligne : {len(known)} photos.")
        uploader = client

    todo = choose(photos, set(known), args.echantillon)
    if not todo:
        print("Rien de nouveau à envoyer. Tout est déjà en ligne.")
        return 0
    megabytes = len(todo) * AVERAGE_MB
    size = f"{megabytes / 1024:.1f} Go" if megabytes >= 1024 else f"{megabytes:.0f} Mo"
    print(f"À envoyer : {len(todo)} photos (environ {size}).")
    if not args.oui and not confirm("On y va ?"):
        print("Rien n'a été envoyé.")
        return 0

    with tqdm(total=len(todo), unit="photo", desc="Import") as bar:
        failures = 0

        def progress(_photo: SourcePhoto, error: str | None) -> None:
            nonlocal failures
            bar.update(1)
            if error:
                failures += 1
                bar.set_postfix_str(f"{failures} erreur(s)")

        report = run_import(todo, uploader, workers=args.processus, on_progress=progress)

    print(f"\nTerminé : {report.sent} photos envoyées ({report.created} nouvelles, {report.updated} mises à jour).")
    log = write_log(report, root)
    if log:
        print(f"{len(report.errors)} photo(s) n'ont pas pu être envoyées. Détail dans : {log}")
        print("Relance le script plus tard : il ne renverra que celles qui manquent.")
    return 0 if not report.errors else 2
