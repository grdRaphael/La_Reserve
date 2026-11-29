"""Parcourt le disque et regroupe les fichiers d'une même photo (paire .CR3 + .JPG)."""

from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass
from pathlib import Path

RAW_EXTENSIONS = {".cr3", ".cr2", ".nef", ".arw", ".raf", ".dng"}
JPG_EXTENSIONS = {".jpg", ".jpeg"}
# Dossiers à ignorer : corbeilles, dossiers système, sorties de logiciels photo.
IGNORED_DIRS = {"$recycle.bin", "system volume information", ".trash", ".trashes", "@eadir"}


@dataclass(frozen=True)
class SourcePhoto:
    """Une photo du disque : un .CR3, un .JPG, ou les deux (même nom, même dossier)."""

    #: Chemin relatif au dossier choisi, sans extension, avec des « / » (ex. « 2024/Lions/IMG_1234 »).
    source_path: str
    #: Nom du dossier qui contient la photo (date, lieu et animaux de la sortie).
    folder: str
    raw: Path | None
    jpg: Path | None

    @property
    def id(self) -> str:
        """Identifiant stable : le même chemin donne toujours le même identifiant."""
        return hashlib.sha1(self.source_path.encode("utf-8")).hexdigest()[:20]

    @property
    def source_format(self) -> str:
        if self.raw and self.jpg:
            return "CR3+JPG"
        return "CR3" if self.raw else "JPG"

    @property
    def main_file(self) -> Path:
        """L'original de référence : le RAW s'il existe, sinon le JPG."""
        main = self.raw or self.jpg
        assert main is not None
        return main


def scan(root: Path) -> list[SourcePhoto]:
    """Toutes les photos sous `root`, triées par chemin. Les fichiers sont seulement lus."""
    groups: dict[tuple[Path, str], dict[str, Path]] = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d.lower() not in IGNORED_DIRS and not d.startswith("."))
        for name in filenames:
            if name.startswith("._"):  # fichiers fantômes créés par macOS sur les disques
                continue
            stem, ext = os.path.splitext(name)
            ext = ext.lower()
            kind = "raw" if ext in RAW_EXTENSIONS else "jpg" if ext in JPG_EXTENSIONS else None
            if kind:
                groups.setdefault((Path(dirpath), stem), {})[kind] = Path(dirpath) / name

    photos = []
    for (directory, stem), files in groups.items():
        relative = (directory / stem).relative_to(root).as_posix()
        photos.append(
            SourcePhoto(
                source_path=relative,
                folder=directory.name if directory != root else root.name,
                raw=files.get("raw"),
                jpg=files.get("jpg"),
            )
        )
    return sorted(photos, key=lambda p: p.source_path)
