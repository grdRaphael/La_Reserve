import io
from pathlib import Path

from conftest import blurred, textured_image, write_jpg
from PIL import Image

from reserve_import.bursts import BurstCandidate, assign_bursts
from reserve_import.images import (
    DISPLAY_SIDE,
    THUMB_SIDE,
    hash_distance,
    prepare_images,
    sharpness_score,
    visual_hash,
)
from reserve_import.scan import SourcePhoto


def test_une_photo_floue_a_un_score_de_nettete_bien_plus_bas():
    sharp = textured_image()
    assert sharpness_score(blurred(sharp)) < sharpness_score(sharp) / 10


def test_le_score_retient_la_zone_la_plus_nette():
    # Un sujet net sur un fond flou (le lion devant la savane) reste « net ».
    image = blurred(textured_image())
    subject = textured_image(150, 100, seed=3)
    image.paste(subject, (500, 350))
    assert sharpness_score(image) > sharpness_score(blurred(textured_image())) * 10


def test_empreinte_visuelle_proche_pour_une_rafale_et_eloignee_sinon():
    base = textured_image().resize((1200, 800))
    almost_same = base.copy()
    almost_same.paste((255, 255, 255), (0, 0, 20, 20))
    other = textured_image(seed=9)
    assert hash_distance(visual_hash(base), visual_hash(almost_same)) <= 2
    assert hash_distance(visual_hash(base), visual_hash(other)) > 12


def test_prepare_une_version_d_affichage_et_une_miniature_en_webp(tmp_path: Path):
    jpg = write_jpg(tmp_path / "IMG_1.JPG", textured_image(4000, 3000), orientation=6)
    prepared = prepare_images(SourcePhoto("IMG_1", "x", raw=None, jpg=jpg))
    display = Image.open(io.BytesIO(prepared.display))
    thumb = Image.open(io.BytesIO(prepared.thumb))
    assert display.format == thumb.format == "WEBP"
    # Orientation appliquée : la photo verticale reste verticale.
    assert display.size[1] == DISPLAY_SIDE and display.size[0] < display.size[1]
    assert max(thumb.size) == THUMB_SIDE
    assert len(prepared.visual_hash) == 16


def test_rafale_regroupe_les_photos_proches_dans_le_temps_et_semblables():
    same = "0f0f0f0f0f0f0f0f"
    photos = [
        BurstCandidate("a", "Lions", "2024-10-15T07:12:03.10", same),
        BurstCandidate("b", "Lions", "2024-10-15T07:12:03.20", same),
        BurstCandidate("c", "Lions", "2024-10-15T07:12:03.30", "0f0f0f0f0f0f0f0e"),
        # Même instant mais image différente (recadrage) : pas dans la rafale.
        BurstCandidate("d", "Lions", "2024-10-15T07:12:03.40", "f0f0f0f0f0f0f0f0"),
        # Semblable mais 10 minutes plus tard : pas une rafale.
        BurstCandidate("e", "Lions", "2024-10-15T07:22:00", same),
        # Même heure mais autre dossier : pas une rafale.
        BurstCandidate("f", "Girafes", "2024-10-15T07:12:03.15", same),
        BurstCandidate("g", "Lions", None, same),
    ]
    assert assign_bursts(photos) == {"a": "a", "b": "a", "c": "a"}
