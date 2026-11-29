"""Fabrique de fausses photos pour les tests : aucune vraie photo n'est nécessaire."""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageFilter
from PIL.TiffImagePlugin import IFDRational

from reserve_import.metadata import CANON_UUID


def textured_image(width: int = 1200, height: int = 800, seed: int = 1) -> Image.Image:
    """Une image pleine de détails fins (bruit coloré), donc très nette."""
    rng = np.random.default_rng(seed)
    pixels = rng.integers(0, 256, size=(height, width, 3), dtype=np.uint8)
    return Image.fromarray(pixels)


def _exif_bytes(tags: dict[int, object]) -> bytes:
    exif = Image.Exif()
    for tag, value in tags.items():
        exif[tag] = value
    return exif.tobytes()


def write_jpg(
    path: Path,
    image: Image.Image | None = None,
    *,
    taken_at: str | None = "2024:10:15 07:12:03",
    orientation: int = 1,
    gps: tuple[float, float] | None = None,
) -> Path:
    image = image or textured_image()
    exif = Image.Exif()
    exif[0x0112] = orientation
    exif[0x0110] = "Canon EOS R50"
    ifd = exif.get_ifd(0x8769)
    if taken_at:
        ifd[0x9003] = taken_at
        ifd[0x9291] = "26"
    ifd[0xA002], ifd[0xA003] = image.size
    if gps:
        gps_ifd = exif.get_ifd(0x8825)
        lat, lon = gps
        gps_ifd[1] = "S" if lat < 0 else "N"
        gps_ifd[2] = _dms(abs(lat))
        gps_ifd[3] = "W" if lon < 0 else "E"
        gps_ifd[4] = _dms(abs(lon))
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "JPEG", quality=92, exif=exif)
    return path


def _dms(value: float) -> tuple[IFDRational, IFDRational, IFDRational]:
    degrees = int(value)
    minutes = int((value - degrees) * 60)
    seconds = round(((value - degrees) * 60 - minutes) * 60, 2)
    return IFDRational(degrees, 1), IFDRational(minutes, 1), IFDRational(int(seconds * 100), 100)


def _box(kind: bytes, payload: bytes) -> bytes:
    return struct.pack(">I4s", 8 + len(payload), kind) + payload


def write_fake_cr3(
    path: Path,
    *,
    taken_at: str = "2024:10:18 18:27:42",
    size: tuple[int, int] = (6000, 4000),
    gps: tuple[float, float] | None = None,
) -> Path:
    """
    Un faux CR3 : seulement la structure de boîtes où Canon range les métadonnées
    (pas d'image RAW dedans). Suffit pour tester la lecture de la date et des dimensions.
    """
    tiff = lambda tags: _exif_bytes(tags)[6:]  # noqa: E731 — on retire l'en-tête « Exif\0\0 »
    cmt1 = tiff({0x0100: size[0], 0x0101: size[1], 0x0110: "Canon EOS R50", 0x0112: 1})
    cmt2 = tiff({0x9003: taken_at, 0x9291: "26", 0xA002: size[0], 0xA003: size[1]})
    blocks = _box(b"CMT1", cmt1) + _box(b"CMT2", cmt2)
    if gps:
        lat, lon = gps
        cmt4 = tiff({1: "S" if lat < 0 else "N", 2: _dms(abs(lat)), 3: "E", 4: _dms(abs(lon))})
        blocks += _box(b"CMT4", cmt4)
    content = _box(b"ftyp", b"crx \x00\x00\x00\x01crx isom") + _box(b"moov", _box(b"uuid", CANON_UUID + blocks))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def blurred(image: Image.Image, radius: float = 4) -> Image.Image:
    return image.filter(ImageFilter.GaussianBlur(radius))


@pytest.fixture
def photo_tree(tmp_path: Path) -> Path:
    """Un faux disque : deux sorties, des paires CR3 + JPG, un JPG seul, des fichiers à ignorer."""
    root = tmp_path / "Archives"
    lions = root / "2024" / "2024_10_15_EC Lions Zebra"
    write_jpg(lions / "IMG_0001.JPG")
    write_fake_cr3(lions / "IMG_0001.CR3")
    write_jpg(lions / "IMG_0002.jpg", textured_image(seed=2), taken_at="2024:10:15 07:15:00")
    (lions / "notes.txt").write_text("pas une photo")
    (lions / "._IMG_0003.JPG").write_bytes(b"fichier fantome macOS")
    write_jpg(root / "$RECYCLE.BIN" / "IMG_9999.JPG")
    write_fake_cr3(root / "2025" / "Blyde River Canyon" / "IMG_0100.CR3")
    return root
