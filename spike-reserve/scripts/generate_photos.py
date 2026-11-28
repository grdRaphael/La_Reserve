"""
Génère des photos de test synthétiques, au format et au poids des futures versions
d'affichage (2 560 px de large, WebP, environ 1 Mo), pour tester la fluidité sans
attendre le vrai échantillon.

Usage : python3 scripts/generate_photos.py [nombre] [dossier]
Par défaut : 2000 photos dans test-photos/
"""

import os
import random
import sys
from multiprocessing import Pool

from PIL import Image, ImageDraw, ImageFilter, ImageFont

WIDTH, HEIGHT = 2560, 1707  # format 3:2 d'un appareil photo
QUALITY = 82

# Palettes « safari » : ciel, sol, sujet.
PALETTES = [
    ((242, 169, 59), (196, 132, 64), (90, 60, 30)),  # savane dorée
    ((120, 170, 210), (170, 150, 90), (60, 50, 40)),  # ciel bleu, herbe sèche
    ((240, 120, 70), (120, 70, 50), (30, 20, 20)),  # coucher de soleil
    ((90, 140, 90), (60, 90, 50), (200, 190, 170)),  # forêt
    ((200, 190, 170), (220, 180, 120), (110, 80, 50)),  # désert
]

LABELS = ["Lion", "Zèbre", "Girafe", "Éléphant", "Paysage", "Portrait", "Marché", "Coucher de soleil"]


def make_photo(args):
    index, out_dir = args
    rng = random.Random(index)
    sky, ground, subject = rng.choice(PALETTES)

    # Fond : dégradé ciel → sol, avec une ligne d'horizon.
    small = Image.new("RGB", (64, 43))
    px = small.load()
    horizon = rng.randint(16, 28)
    for y in range(43):
        for x in range(64):
            base = sky if y < horizon else ground
            jitter = rng.randint(-18, 18)
            px[x, y] = tuple(max(0, min(255, c + jitter)) for c in base)
    img = small.resize((WIDTH, HEIGHT), Image.BICUBIC)

    # Un « sujet » flou et quelques formes, pour imiter une composition.
    draw = ImageDraw.Draw(img)
    cx, cy = rng.randint(600, 1960), rng.randint(500, 1200)
    r = rng.randint(180, 420)
    draw.ellipse((cx - r, cy - r * 0.7, cx + r, cy + r * 0.7), fill=subject)
    for _ in range(rng.randint(3, 8)):
        x, y = rng.randint(0, WIDTH), rng.randint(horizon * 40, HEIGHT)
        w = rng.randint(40, 260)
        draw.ellipse((x - w, y - w // 3, x + w, y + w // 3), fill=tuple(max(0, c - 40) for c in ground))
    img = img.filter(ImageFilter.GaussianBlur(radius=rng.uniform(1.0, 6.0)))

    # Grain fin : c'est lui qui donne un poids réaliste après compression.
    # (Bruit coloré dosé pour viser ~0,8 à 1,2 Mo par photo, comme une vraie photo.)
    noise = Image.frombytes("RGB", (WIDTH, HEIGHT), rng.randbytes(WIDTH * HEIGHT * 3))
    img = Image.blend(img, noise, alpha=rng.uniform(0.12, 0.15))

    # Étiquette lisible, pour reconnaître les photos pendant les tests.
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 110)
    except OSError:
        font = ImageFont.load_default()
    label = f"#{index:04d} · {rng.choice(LABELS)}"
    draw.text((80, 80), label, fill=(255, 255, 255), font=font, stroke_width=6, stroke_fill=(0, 0, 0))

    path = os.path.join(out_dir, f"photo-{index:04d}.webp")
    img.save(path, "WEBP", quality=QUALITY, method=4)
    return os.path.getsize(path)


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
    out_dir = sys.argv[2] if len(sys.argv) > 2 else "test-photos"
    os.makedirs(out_dir, exist_ok=True)
    with Pool() as pool:
        sizes = pool.map(make_photo, [(i, out_dir) for i in range(1, count + 1)], chunksize=8)
    total = sum(sizes)
    print(f"{count} photos générées dans {out_dir}/")
    print(f"Poids moyen : {total / count / 1024:.0f} Ko · total : {total / 1024 / 1024:.0f} Mo")


if __name__ == "__main__":
    main()
