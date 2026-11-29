"""Prépare les images envoyées en ligne et calcule la netteté et l'empreinte visuelle.

On travaille sur une image de 3 000 px de large au plus (la moitié de l'original) :
- un JPG du boîtier se décode directement à mi-taille, ce qui est très rapide ;
- un CR3 seul se décode à mi-taille avec rawpy (LibRaw, ~0,4 s).
La netteté est mesurée sur cette image, bien plus fine que la version affichée (2 560 px),
et toujours à la même échelle, pour que les scores soient comparables entre photos.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from .scan import SourcePhoto

WORKING_SIDE = 3000
DISPLAY_SIDE = 2560
THUMB_SIDE = 400
DISPLAY_QUALITY = 82
THUMB_QUALITY = 75
#: Grille de zones pour trouver la plus nette (la photo d'un lion a souvent un fond flou).
SHARPNESS_GRID = 8


@dataclass
class PreparedImages:
    display: bytes
    thumb: bytes
    sharpness: float
    visual_hash: str


def load_working_image(photo: SourcePhoto) -> Image.Image:
    """L'image de travail, dans le bon sens, en RVB, de 3 000 px de côté au plus."""
    if photo.jpg:
        with Image.open(photo.jpg) as im:
            im.draft("RGB", (WORKING_SIDE, WORKING_SIDE))
            image = ImageOps.exif_transpose(im).convert("RGB")
    else:
        import rawpy  # chargé seulement si besoin : c'est la partie la plus lourde

        assert photo.raw is not None
        with rawpy.imread(str(photo.raw)) as raw:
            # half_size : décode à mi-résolution, 4 fois plus vite. L'orientation est appliquée.
            rgb = raw.postprocess(half_size=True, use_camera_wb=True, output_bps=8)
        image = Image.fromarray(rgb)
    image.thumbnail((WORKING_SIDE, WORKING_SIDE), Image.Resampling.LANCZOS)
    return image


def to_webp(image: Image.Image, side: int, quality: int) -> bytes:
    copy = image.copy()
    copy.thumbnail((side, side), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    copy.save(buffer, "WEBP", quality=quality, method=4)
    return buffer.getvalue()


def sharpness_score(image: Image.Image, grid: int = SHARPNESS_GRID) -> float:
    """
    Netteté de la zone la plus nette : variance du laplacien, calculée zone par zone.
    Plus le score est haut, plus il y a de détails fins. Une photo floue a un score bas
    partout ; une photo nette sur fond flou a au moins une zone au score élevé.
    """
    gray = np.asarray(image.convert("L"), dtype=np.float32)
    laplacian = gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:] - 4 * gray[1:-1, 1:-1]
    height, width = laplacian.shape
    tile_h, tile_w = max(1, height // grid), max(1, width // grid)
    best = 0.0
    for row in range(grid):
        for col in range(grid):
            tile = laplacian[row * tile_h : (row + 1) * tile_h, col * tile_w : (col + 1) * tile_w]
            if tile.size:
                best = max(best, float(tile.var()))
    return round(best, 1)


def visual_hash(image: Image.Image) -> str:
    """
    Empreinte visuelle (« dHash ») sur 64 bits : deux photos presque identiques ont des
    empreintes qui ne diffèrent que de quelques bits. Sert à repérer rafales et doublons.
    """
    small = np.asarray(image.convert("L").resize((9, 8), Image.Resampling.LANCZOS), dtype=np.int16)
    bits = (small[:, 1:] > small[:, :-1]).flatten()
    value = 0
    for bit in bits:
        value = (value << 1) | int(bit)
    return f"{value:016x}"


def hash_distance(a: str, b: str) -> int:
    """Nombre de bits différents entre deux empreintes visuelles."""
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def prepare_images(photo: SourcePhoto) -> PreparedImages:
    image = load_working_image(photo)
    return PreparedImages(
        display=to_webp(image, DISPLAY_SIDE, DISPLAY_QUALITY),
        thumb=to_webp(image, THUMB_SIDE, THUMB_QUALITY),
        sharpness=sharpness_score(image),
        visual_hash=visual_hash(image),
    )


def image_size(path: Path) -> tuple[int, int]:
    with Image.open(path) as im:
        return im.size
