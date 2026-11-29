"""Le déroulé d'un import : préparer chaque photo, l'envoyer, puis enregistrer sa fiche."""

from __future__ import annotations

import random
import traceback
from collections.abc import Callable, Iterable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from itertools import groupby
from pathlib import Path
from typing import Protocol

from .bursts import BurstCandidate, assign_bursts
from .images import image_size, prepare_images
from .metadata import read_metadata
from .scan import SourcePhoto


class Uploader(Protocol):
    def put_file(self, key: str, data: bytes, content_type: str = "image/webp") -> None: ...
    def register(self, records: list[dict]) -> dict: ...


@dataclass
class Prepared:
    """Une photo prête : sa fiche (sans rafale) et ses deux images."""

    record: dict
    display: bytes
    thumb: bytes


@dataclass
class Report:
    found: int = 0
    skipped: int = 0
    sent: int = 0
    created: int = 0
    updated: int = 0
    errors: list[tuple[str, str]] = field(default_factory=list)


def prepare(photo: SourcePhoto) -> Prepared:
    """Lit l'original, crée les deux images et la fiche. Ne modifie jamais l'original."""
    meta = read_metadata(photo.main_file)
    if photo.jpg and photo.raw:
        # Le JPG du boîtier a souvent des métadonnées plus simples à lire : on complète avec lui.
        jpg_meta = read_metadata(photo.jpg)
        meta.taken_at = meta.taken_at or jpg_meta.taken_at
        meta.width, meta.height = meta.width or jpg_meta.width, meta.height or jpg_meta.height
        meta.latitude = meta.latitude if meta.latitude is not None else jpg_meta.latitude
        meta.longitude = meta.longitude if meta.longitude is not None else jpg_meta.longitude

    images = prepare_images(photo)
    width, height = meta.width, meta.height
    if not (width and height):
        width, height = image_size(photo.jpg) if photo.jpg else (0, 0)
    if not (width and height):
        raise ValueError("dimensions introuvables")

    record = {
        "id": photo.id,
        "sourcePath": photo.source_path,
        "sourceFormat": photo.source_format,
        "sourceSize": photo.main_file.stat().st_size,
        "folder": photo.folder,
        "takenAt": meta.taken_at,
        "width": width,
        "height": height,
        "latitude": meta.latitude,
        "longitude": meta.longitude,
        "thumbKey": f"thumb/{photo.id}.webp",
        "displayKey": f"display/{photo.id}.webp",
        "hdKey": None,
        "sharpnessScore": images.sharpness,
        "visualHash": images.visual_hash,
        "burstId": None,
    }
    return Prepared(record=record, display=images.display, thumb=images.thumb)


def _prepare_safely(photo: SourcePhoto) -> tuple[SourcePhoto, Prepared | None, str | None]:
    try:
        return photo, prepare(photo), None
    except Exception as err:  # une photo abîmée ne doit pas arrêter tout l'import
        return photo, None, f"{err.__class__.__name__}: {err}\n{traceback.format_exc(limit=2)}"


def choose(photos: list[SourcePhoto], known: set[str], sample: int | None, seed: int = 7) -> list[SourcePhoto]:
    """Les photos à traiter : seulement les nouvelles, ou un échantillon au hasard pour les tests."""
    todo = [p for p in photos if p.id not in known]
    if sample is not None and sample < len(todo):
        todo = sorted(random.Random(seed).sample(todo, sample), key=lambda p: p.source_path)
    return todo


def run_import(
    photos: Iterable[SourcePhoto],
    uploader: Uploader,
    *,
    workers: int | None = None,
    on_progress: Callable[[SourcePhoto, str | None], None] | None = None,
    executor_factory: Callable[[], object] | None = None,
) -> Report:
    """
    Prépare et envoie les photos, dossier par dossier. Pour chaque dossier : les images
    partent dès qu'elles sont prêtes, puis les rafales sont repérées et les fiches enregistrées.
    Une fiche n'est enregistrée qu'une fois ses images en ligne : l'app ne montre jamais
    une photo sans image. Si l'import s'interrompt, il suffit de le relancer.
    """
    report = Report()
    photo_list = list(photos)
    report.found = len(photo_list)
    make_executor = executor_factory or (lambda: ProcessPoolExecutor(max_workers=workers))

    with make_executor() as executor:  # type: ignore[attr-defined]
        for _folder, group in groupby(photo_list, key=lambda p: str(Path(p.source_path).parent)):
            records: list[dict] = []
            for photo, prepared, error in executor.map(_prepare_safely, list(group)):  # type: ignore[attr-defined]
                if error or prepared is None:
                    report.errors.append((photo.source_path, error or "inconnue"))
                    if on_progress:
                        on_progress(photo, error)
                    continue
                try:
                    uploader.put_file(prepared.record["thumbKey"], prepared.thumb)
                    uploader.put_file(prepared.record["displayKey"], prepared.display)
                except Exception as err:
                    report.errors.append((photo.source_path, f"envoi : {err}"))
                    if on_progress:
                        on_progress(photo, str(err))
                    continue
                records.append(prepared.record)
                report.sent += 1
                if on_progress:
                    on_progress(photo, None)

            if not records:
                continue
            bursts = assign_bursts(
                [BurstCandidate(r["id"], r["folder"], r["takenAt"], r["visualHash"]) for r in records]
            )
            for record in records:
                record["burstId"] = bursts.get(record["id"])
            result = uploader.register(records)
            report.created += result["created"]
            report.updated += result["updated"]
    return report
