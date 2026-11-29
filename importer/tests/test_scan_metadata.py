from pathlib import Path

from conftest import textured_image, write_fake_cr3, write_jpg

from reserve_import.metadata import read_metadata
from reserve_import.scan import scan


def test_regroupe_les_paires_et_ignore_le_reste(photo_tree: Path):
    photos = {p.source_path: p for p in scan(photo_tree)}
    assert sorted(photos) == [
        "2024/2024_10_15_EC Lions Zebra/IMG_0001",
        "2024/2024_10_15_EC Lions Zebra/IMG_0002",
        "2025/Blyde River Canyon/IMG_0100",
    ]
    pair = photos["2024/2024_10_15_EC Lions Zebra/IMG_0001"]
    assert pair.source_format == "CR3+JPG"
    assert pair.main_file.suffix == ".CR3"
    assert pair.folder == "2024_10_15_EC Lions Zebra"
    assert photos["2024/2024_10_15_EC Lions Zebra/IMG_0002"].source_format == "JPG"
    assert photos["2025/Blyde River Canyon/IMG_0100"].source_format == "CR3"


def test_identifiant_stable_et_independant_de_la_lettre_du_disque(photo_tree: Path, tmp_path: Path):
    first = {p.source_path: p.id for p in scan(photo_tree)}
    # Le même disque monté ailleurs (une autre lettre sous Windows) donne les mêmes identifiants.
    moved = photo_tree.rename(tmp_path / "Autre lettre")
    assert {p.source_path: p.id for p in scan(moved)} == first
    assert all(len(i) == 20 for i in first.values())


def test_lit_date_dimensions_et_gps_d_un_jpg(tmp_path: Path):
    path = write_jpg(tmp_path / "a.jpg", textured_image(1200, 800), gps=(-24.5, 31.25))
    meta = read_metadata(path)
    assert meta.taken_at == "2024-10-15T07:12:03.26"
    assert (meta.width, meta.height) == (1200, 800)
    assert meta.latitude == -24.5
    assert meta.longitude == 31.25


def test_photo_verticale_dimensions_dans_le_bon_sens(tmp_path: Path):
    path = write_jpg(tmp_path / "v.jpg", textured_image(1200, 800), orientation=6)
    meta = read_metadata(path)
    assert (meta.width, meta.height) == (800, 1200)


def test_lit_les_metadonnees_canon_d_un_cr3(tmp_path: Path):
    path = write_fake_cr3(tmp_path / "IMG_1899.CR3", gps=(-24.388, 31.0))
    meta = read_metadata(path)
    assert meta.taken_at == "2024-10-18T18:27:42.26"
    assert (meta.width, meta.height) == (6000, 4000)
    assert meta.latitude == -24.388
    assert meta.longitude == 31.0


def test_fichier_abime_donne_des_metadonnees_vides_sans_planter(tmp_path: Path):
    broken = tmp_path / "abime.CR3"
    broken.write_bytes(b"pas du tout un CR3")
    assert read_metadata(broken).taken_at is None
