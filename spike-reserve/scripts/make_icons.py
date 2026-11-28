"""Génère les icônes de la PWA (rond doré + « R »)."""
from PIL import Image, ImageDraw, ImageFont

def icon(size, path):
    img = Image.new("RGB", (size, size), (20, 17, 15))
    d = ImageDraw.Draw(img)
    m = size * 0.12
    d.ellipse((m, m, size - m, size - m), fill=(242, 169, 59))
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", int(size * 0.5))
    except OSError:
        font = ImageFont.load_default()
    d.text((size / 2, size / 2), "R", fill=(20, 17, 15), font=font, anchor="mm")
    img.save(path)

for s, p in ((192, "public/icon-192.png"), (512, "public/icon-512.png"), (180, "public/apple-touch-icon.png")):
    icon(s, p)
print("icônes OK")
