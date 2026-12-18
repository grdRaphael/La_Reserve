"""
Les masques de détourage des îles (demande du 18/12, « Ciels de la pousse »).

Les illustrations des îles ont un fond rose peint dans l'image. Pour les poser sur un ciel, on
ne touche pas aux dessins : on calcule à côté un masque (blanc + transparence) que l'app applique
en CSS. Le rose est reconnu à sa couleur, mais seulement là où il forme le fond : la zone reliée
aux bords, et les trous de rose assez grands (entre les branches). Les reflets clairs de l'île
(écume, crème) gardent donc leur opacité. Une bande fine adoucit le contour sans halo rose.

    python3 scripts/island_masks.py            (lit et écrit dans private/iles/, ignoré par Git)

Écrit « <nom>-masque.webp » pour chaque île et affiche le cadre utile de chaque dessin
(gauche, droite, haut, bas, en fractions), repris dans src/screens/islands/Island.tsx.
"""

import os
import sys
from collections import deque

import numpy as np
from PIL import Image

FOLDER = os.path.join(os.path.dirname(__file__), '..', 'private', 'iles')
ISLANDS = [
    '02-La-pousse',
    '03-La-premiere-ombre',
    '04-Les-deux-rives',
    '05-Le-baobab',
    '08-Le-refuge-du-baobab',
]
CORE = 30  # distance au rose en dessous de laquelle un pixel est du fond
SOFT = 80  # au-delà, un pixel de contour est entièrement opaque
MIN_HOLE = 12  # un trou de rose plus petit reste opaque (reflet, pas du fond)


def components(mask):
    """Étiquette les zones connexes (4-voisins) d'un masque booléen."""
    height, width = mask.shape
    labels = np.zeros(mask.shape, dtype=np.int32)
    sizes = [0]
    touches = [False]
    flat = mask.ravel()
    flat_labels = labels.ravel()
    for start in np.flatnonzero(flat):
        if flat_labels[start]:
            continue
        label = len(sizes)
        flat_labels[start] = label
        queue = deque([start])
        size = 0
        border = False
        while queue:
            index = queue.popleft()
            size += 1
            y, x = divmod(index, width)
            if x in (0, width - 1) or y in (0, height - 1):
                border = True
            for nxt, ok in (
                (index - 1, x > 0),
                (index + 1, x < width - 1),
                (index - width, y > 0),
                (index + width, y < height - 1),
            ):
                if ok and flat[nxt] and not flat_labels[nxt]:
                    flat_labels[nxt] = label
                    queue.append(nxt)
        sizes.append(size)
        touches.append(border)
    return labels, np.array(sizes), np.array(touches)


def dilate(mask, steps):
    out = mask.copy()
    for _ in range(steps):
        grown = out.copy()
        grown[1:, :] |= out[:-1, :]
        grown[:-1, :] |= out[1:, :]
        grown[:, 1:] |= out[:, :-1]
        grown[:, :-1] |= out[:, 1:]
        out = grown
    return out


def mask_for(name):
    image = Image.open(os.path.join(FOLDER, f'{name}.webp')).convert('RGB')
    rgb = np.asarray(image).astype(np.float32)
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    pink = np.median(border, axis=0)
    # Le rose varie un peu de haut en bas : une référence par ligne, prise sur les bords.
    rows = np.concatenate([rgb[:, :12], rgb[:, -12:]], axis=1)
    near = np.linalg.norm(rows - pink, axis=2) < CORE
    reference = np.where(
        near.any(axis=1)[:, None],
        np.nan_to_num(
            np.nansum(np.where(near[..., None], rows, 0), axis=1) / np.maximum(near.sum(axis=1), 1)[:, None]
        ),
        pink,
    )
    distance = np.linalg.norm(rgb - reference[:, None, :], axis=2)

    core = distance < CORE
    labels, sizes, touches = components(core)
    keep = touches | (sizes >= MIN_HOLE)
    keep[0] = False
    background = keep[labels]

    band = dilate(background, 2) & ~background
    alpha = np.ones(core.shape, dtype=np.float32)
    alpha[background] = 0
    alpha[band] = np.clip((distance[band] - CORE) / (SOFT - CORE), 0, 1)

    out = np.zeros((*alpha.shape, 4), dtype=np.uint8)
    out[..., :3] = 255
    out[..., 3] = np.round(alpha * 255)
    Image.fromarray(out, 'RGBA').save(os.path.join(FOLDER, f'{name}-masque.webp'), lossless=True, quality=100)

    ys, xs = np.nonzero(alpha > 0.5)
    height, width = alpha.shape
    box = (xs.min() / width, (xs.max() + 1) / width, ys.min() / height, (ys.max() + 1) / height)
    print(f"{name}: cadre {', '.join(f'{v:.4f}' for v in box)} · rose {pink.round().astype(int).tolist()}")
    return box


if __name__ == '__main__':
    for island in sys.argv[1:] or ISLANDS:
        mask_for(island)
