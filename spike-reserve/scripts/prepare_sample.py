"""
Prépare un dossier de vraies photos pour le spike (ébauche du futur script d'import, ticket n°14).

- Regroupe les paires .CR3 + .JPG (même nom) en une seule photo.
- Part du JPG du boîtier quand il existe (rapide) ; sinon décode le .CR3 avec `sips` (macOS).
- Écrit une version d'affichage de 2 560 px en WebP dans le dossier de sortie.
- Ne modifie jamais les originaux.

Usage : python3 -I scripts/prepare_sample.py "<dossier source>" [dossier de sortie]
Par défaut, la sortie va dans real-sample/ (ignoré par Git : les vraies photos ne partent jamais sur GitHub).
"""

import os
import subprocess
import sys
import tempfile
from multiprocessing import Pool

from PIL import Image, ImageOps

MAX_SIDE = 2560
QUALITY = 82
RAW_EXT = {".cr3", ".cr2", ".nef", ".arw", ".raf", ".dng"}
JPG_EXT = {".jpg", ".jpeg"}


def group_photos(src):
    """Une entrée par photo : {nom: {"jpg": chemin, "raw": chemin}}."""
    photos = {}
    for name in sorted(os.listdir(src)):
        stem, ext = os.path.splitext(name)
        ext = ext.lower()
        if ext in JPG_EXT:
            photos.setdefault(stem, {})["jpg"] = os.path.join(src, name)
        elif ext in RAW_EXT:
            photos.setdefault(stem, {})["raw"] = os.path.join(src, name)
    return photos


def convert(args):
    stem, files, out_dir = args
    out = os.path.join(out_dir, f"{stem}.webp")
    if os.path.exists(out):
        return stem, "déjà fait", os.path.getsize(out)
    tmp = None
    try:
        if "jpg" in files:
            source, origin = files["jpg"], "JPG"
        else:
            fd, tmp = tempfile.mkstemp(suffix=".jpg")
            os.close(fd)
            subprocess.run(
                ["sips", "-s", "format", "jpeg", "-Z", str(MAX_SIDE), files["raw"], "--out", tmp],
                check=True,
                capture_output=True,
            )
            source, origin = tmp, "RAW"
        with Image.open(source) as im:
            im.draft("RGB", (MAX_SIDE, MAX_SIDE))
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((MAX_SIDE, MAX_SIDE))
            im.save(out, "WEBP", quality=QUALITY, method=4)
        return stem, origin, os.path.getsize(out)
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    out_dir = sys.argv[2] if len(sys.argv) > 2 else "real-sample"
    os.makedirs(out_dir, exist_ok=True)
    photos = group_photos(src)
    pairs = sum(1 for f in photos.values() if "jpg" in f and "raw" in f)
    print(f"{len(photos)} photos trouvées ({pairs} paires RAW + JPG).")
    with Pool() as pool:
        results = pool.map(convert, [(s, f, out_dir) for s, f in photos.items()])
    from_raw = sum(1 for _, origin, _ in results if origin == "RAW")
    total = sum(size for _, _, size in results)
    print(f"Versions d'affichage écrites dans {out_dir}/ ({from_raw} décodées depuis le RAW).")
    print(f"Poids moyen : {total / len(results) / 1024:.0f} Ko")


if __name__ == "__main__":
    main()
