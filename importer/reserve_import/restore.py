"""Restaurer une sauvegarde de La Réserve (ticket n°27).

Remplace TOUTES les données en ligne (tri, tags, progression) par celles de la sauvegarde.
Les photos elles-mêmes ne sont pas touchées : elles restent dans l'espace photos.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

#: Ordre de réimport : les tags avant les photos taguées, les photos avant leur journal…
TABLES = ["tag", "photo", "photo_tag", "photo_suggestion", "photo_usage", "progress", "game_state", "event"]
CHUNK = 200


def read_backup(path: Path) -> dict:
    raw = path.read_bytes()
    if raw[:2] == b"\x1f\x8b":  # fichier compressé (.json.gz)
        raw = gzip.decompress(raw)
    backup = json.loads(raw.decode("utf-8"))
    if backup.get("app") != "la-reserve" or backup.get("version") != 1:
        raise ValueError("Ce fichier n'est pas une sauvegarde de La Réserve.")
    return backup


def chunks(rows: list[dict], size: int = CHUNK):
    for start in range(0, len(rows), size):
        yield rows[start : start + size]


def restore(client, backup: dict, on_progress=None) -> dict[str, int]:
    """Vide la base en ligne, puis réinsère chaque table par paquets."""
    client.restore_wipe()
    counts: dict[str, int] = {}
    for table in TABLES:
        rows = backup["tables"].get(table, [])
        for chunk in chunks(rows):
            client.restore_rows(table, chunk)
        counts[table] = len(rows)
        if on_progress:
            on_progress(table, len(rows))
    return counts
