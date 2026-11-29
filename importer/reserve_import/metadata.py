"""Lit la date, les dimensions, l'orientation et le GPS d'une photo (JPG ou CR3).

Le JPG se lit avec exifread. Le CR3 est un conteneur (le même format de « boîtes » que
les vidéos MP4) : Canon y range ses données EXIF dans des boîtes CMT1 à CMT4, chacune
étant un petit fichier TIFF qu'exifread sait lire.
"""

from __future__ import annotations

import io
import struct
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

import exifread

CANON_UUID = bytes.fromhex("85c0b687820f11e08111f4ce462b6a48")


@dataclass
class Metadata:
    #: Heure de prise de vue de l'appareil, ISO 8601 sans fuseau (ex. « 2024-10-15T07:12:03.26 »).
    taken_at: str | None = None
    #: Dimensions de l'original, dans le bon sens (une photo verticale a height > width).
    width: int | None = None
    height: int | None = None
    #: Orientation EXIF (1 = normale, 6 et 8 = tournée d'un quart de tour).
    orientation: int = 1
    latitude: float | None = None
    longitude: float | None = None


def _boxes(f: BinaryIO, start: int, end: int) -> Iterator[tuple[bytes, int, int]]:
    """Les boîtes ISO BMFF entre `start` et `end` : (type, début du contenu, fin)."""
    pos = start
    while pos + 8 <= end:
        f.seek(pos)
        size, kind = struct.unpack(">I4s", f.read(8))
        header = 8
        if size == 1:
            size = struct.unpack(">Q", f.read(8))[0]
            header = 16
        elif size == 0:
            size = end - pos
        if size < header:
            return
        yield kind, pos + header, pos + size
        pos += size


def cr3_tiff_blocks(path: Path) -> dict[str, bytes]:
    """Les blocs EXIF (CMT1 à CMT4) rangés par Canon dans un fichier CR3."""
    blocks: dict[str, bytes] = {}
    with open(path, "rb") as f:
        f.seek(0, io.SEEK_END)
        end = f.tell()
        for kind, start, stop in _boxes(f, 0, end):
            if kind != b"moov":
                continue
            for kind2, start2, stop2 in _boxes(f, start, stop):
                if kind2 != b"uuid":
                    continue
                f.seek(start2)
                if f.read(16) != CANON_UUID:
                    continue
                for kind3, start3, stop3 in _boxes(f, start2 + 16, stop2):
                    if kind3.startswith(b"CMT"):
                        f.seek(start3)
                        blocks[kind3.decode("ascii")] = f.read(stop3 - start3)
    return blocks


class _Ratios:
    """Valeurs GPS au même format que celles d'exifread (une liste dans `.values`)."""

    def __init__(self, values: list[float]):
        self.values = values


def _cr3_gps(block: bytes) -> dict[str, object]:
    """
    Le bloc CMT4 est un répertoire GPS isolé : exifread ne sait pas qu'il s'agit de GPS
    et donne de mauvais noms. Pillow le lit tel quel : tags 1 à 4 = latitude et longitude.
    """
    from PIL import Image

    exif = Image.Exif()
    exif.load(b"Exif\x00\x00" + block)
    if 2 not in exif or 4 not in exif:
        return {}
    return {
        "GPSLatitudeRef": exif.get(1, "N"),
        "GPSLatitude": _Ratios([float(v) for v in exif[2]]),
        "GPSLongitudeRef": exif.get(3, "E"),
        "GPSLongitude": _Ratios([float(v) for v in exif[4]]),
    }


def _tags_by_name(tags: dict) -> dict[str, object]:
    """Range les tags par leur nom court (« DateTimeOriginal »), quel que soit leur groupe."""
    return {name.split(" ", 1)[-1]: value for name, value in tags.items()}


def _read_tags(path: Path) -> dict[str, object]:
    if path.suffix.lower() == ".cr3":
        tags: dict[str, object] = {}
        blocks = cr3_tiff_blocks(path)
        for block_name in ("CMT1", "CMT2"):
            block = blocks.get(block_name)
            if block:
                tags.update(_tags_by_name(exifread.process_file(io.BytesIO(block), details=False)))
        gps = blocks.get("CMT4")
        if gps:
            tags.update(_cr3_gps(gps))
        return tags
    with open(path, "rb") as f:
        return _tags_by_name(exifread.process_file(f, details=False))


def _first_int(value: object) -> int | None:
    values = getattr(value, "values", None)
    if isinstance(values, list) and values:
        try:
            return int(values[0])
        except (TypeError, ValueError):
            return None
    return None


def _ratio_to_float(value: object) -> float:
    return float(value.num) / float(value.den) if getattr(value, "den", 0) else float(value)  # type: ignore[attr-defined]


def _gps_coordinate(values: object, ref: object) -> float | None:
    parts = getattr(values, "values", None)
    if not isinstance(parts, list) or len(parts) != 3:
        return None
    degrees, minutes, seconds = (_ratio_to_float(p) for p in parts)
    coordinate = degrees + minutes / 60 + seconds / 3600
    if str(ref).strip().upper() in {"S", "W"}:
        coordinate = -coordinate
    return round(coordinate, 6)


def _taken_at(tags: dict[str, object]) -> str | None:
    raw = str(tags.get("DateTimeOriginal") or tags.get("DateTime") or "").strip()
    if len(raw) < 19 or raw.startswith("0000"):
        return None
    date, time = raw[:10].replace(":", "-"), raw[11:19]
    subsec = str(tags.get("SubSecTimeOriginal") or "").strip()
    return f"{date}T{time}" + (f".{subsec}" if subsec.isdigit() else "")


def read_metadata(path: Path) -> Metadata:
    """Métadonnées d'un original. Ne lève jamais d'erreur : ce qui manque reste vide."""
    try:
        tags = _read_tags(path)
    except Exception:  # fichier abîmé ou format inattendu : on continue sans métadonnées
        return Metadata()

    meta = Metadata(taken_at=_taken_at(tags))
    meta.orientation = _first_int(tags.get("Orientation")) or 1
    width = _first_int(tags.get("ExifImageWidth")) or _first_int(tags.get("ImageWidth"))
    height = _first_int(tags.get("ExifImageLength")) or _first_int(tags.get("ImageLength"))
    if width and height and meta.orientation in (5, 6, 7, 8):
        width, height = height, width
    meta.width, meta.height = width, height

    if "GPSLatitude" in tags and "GPSLongitude" in tags:
        meta.latitude = _gps_coordinate(tags["GPSLatitude"], tags.get("GPSLatitudeRef", "N"))
        meta.longitude = _gps_coordinate(tags["GPSLongitude"], tags.get("GPSLongitudeRef", "E"))
    return meta
