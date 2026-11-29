import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
import requests
from conftest import textured_image, write_jpg

from reserve_import.api import ApiClient, ApiConfig, ApiError
from reserve_import.pipeline import choose, run_import
from reserve_import.scan import scan


class FakeUploader:
    """Enregistre ce qui est envoyé, dans l'ordre."""

    def __init__(self, fail_on: str | None = None):
        self.calls: list[tuple[str, str]] = []
        self.records: list[dict] = []
        self.fail_on = fail_on

    def put_file(self, key: str, data: bytes, content_type: str = "image/webp") -> None:
        if self.fail_on and self.fail_on in key:
            raise ApiError("réseau coupé")
        self.calls.append(("file", key))

    def register(self, records: list[dict]) -> dict:
        self.calls.extend(("record", r["id"]) for r in records)
        self.records.extend(records)
        return {"created": len(records), "updated": 0}


def threads():
    return ThreadPoolExecutor(max_workers=2)


def test_envoie_les_images_avant_la_fiche_et_remplit_la_fiche(tmp_path: Path):
    root = tmp_path / "disque"
    write_jpg(root / "Lions" / "IMG_1.JPG")
    write_jpg(root / "Lions" / "IMG_2.JPG", textured_image(seed=5), taken_at="2024:10:15 09:00:00")
    photos = scan(root)
    uploader = FakeUploader()

    report = run_import(photos, uploader, executor_factory=threads)

    assert (report.sent, report.created, report.errors) == (2, 2, [])
    first_record = next(i for i, call in enumerate(uploader.calls) if call[0] == "record")
    assert all(call[0] == "file" for call in uploader.calls[:first_record])
    record = next(r for r in uploader.records if r["sourcePath"] == "Lions/IMG_1")
    assert record["takenAt"] == "2024-10-15T07:12:03.26"
    assert record["sourceFormat"] == "JPG"
    assert record["sourceSize"] == (root / "Lions" / "IMG_1.JPG").stat().st_size
    assert record["displayKey"] == f"display/{record['id']}.webp"
    assert record["sharpnessScore"] > 0


def test_repere_une_rafale_dans_un_dossier(tmp_path: Path):
    root = tmp_path / "disque"
    image = textured_image()
    write_jpg(root / "Lions" / "IMG_1.JPG", image, taken_at="2024:10:15 07:12:03")
    write_jpg(root / "Lions" / "IMG_2.JPG", image, taken_at="2024:10:15 07:12:04")
    uploader = FakeUploader()
    run_import(scan(root), uploader, executor_factory=threads)
    assert {r["burstId"] for r in uploader.records} == {uploader.records[0]["id"]}


def test_une_photo_abimee_ou_un_envoi_rate_n_arretent_pas_l_import(tmp_path: Path):
    root = tmp_path / "disque"
    write_jpg(root / "A" / "IMG_1.JPG")
    (root / "A" / "IMG_2.JPG").write_bytes(b"jpg abime")
    write_jpg(root / "A" / "IMG_3.JPG", textured_image(seed=4))
    photos = scan(root)
    failing_id = next(p.id for p in photos if p.source_path == "A/IMG_3")
    uploader = FakeUploader(fail_on=failing_id)

    report = run_import(photos, uploader, executor_factory=threads)

    assert report.sent == 1
    assert sorted(path for path, _ in report.errors) == ["A/IMG_2", "A/IMG_3"]
    # La fiche d'une photo dont l'image n'est pas partie n'est jamais enregistrée.
    assert [r["sourcePath"] for r in uploader.records] == ["A/IMG_1"]


def test_ne_renvoie_que_les_nouvelles_photos_et_sait_faire_un_echantillon(photo_tree: Path):
    photos = scan(photo_tree)
    known = {photos[0].id}
    assert [p.id for p in choose(photos, known, None)] == [p.id for p in photos[1:]]
    sample = choose(photos, set(), 2)
    assert len(sample) == 2
    assert sample == choose(photos, set(), 2)  # même tirage à chaque fois


class FakeSession(requests.Session):
    def __init__(self, statuses: list[int]):
        super().__init__()
        self.statuses = statuses
        self.seen_headers: list[dict] = []

    def request(self, method, url, **kwargs):  # type: ignore[override]
        self.seen_headers.append(dict(self.headers))
        response = requests.Response()
        response.status_code = self.statuses.pop(0)
        response._content = b'{"subjects": 41}'
        return response


def test_le_client_reessaie_quand_le_serveur_hoquette(monkeypatch):
    monkeypatch.setattr("reserve_import.api.time.sleep", lambda _s: None)
    session = FakeSession([503, 502, 200])
    client = ApiClient(ApiConfig("https://exemple.test/", "cle"), session=session)
    assert client.update_catalog() == 41
    assert session.seen_headers[0]["Authorization"] == "Bearer cle"


def test_le_client_s_arrete_net_sur_une_cle_refusee(monkeypatch):
    monkeypatch.setattr("reserve_import.api.time.sleep", lambda _s: None)
    client = ApiClient(ApiConfig("https://exemple.test", "mauvaise"), session=FakeSession([401]))
    with pytest.raises(ApiError, match="401"):
        client.update_catalog()


def test_le_client_ajoute_le_jeton_cloudflare_access_s_il_est_regle():
    session = FakeSession([200])
    config = ApiConfig("https://exemple.test", "cle", access_client_id="id", access_client_secret="secret")
    ApiClient(config, session=session).update_catalog()
    assert session.seen_headers[0]["CF-Access-Client-Id"] == "id"


@pytest.mark.skipif(not os.environ.get("REAL_SAMPLE"), reason="dossier de vraies photos non fourni")
def test_echantillon_reel_y_compris_un_cr3_sans_jpg():
    """Lancé à la main avec REAL_SAMPLE=<dossier> : jamais sur GitHub (pas de vraies photos)."""
    photos = scan(Path(os.environ["REAL_SAMPLE"]))
    uploader = FakeUploader()
    report = run_import(photos, uploader, executor_factory=threads)
    assert report.errors == []
    assert all(r["takenAt"] and r["width"] and r["height"] for r in uploader.records)
    assert any(r["sourceFormat"] == "CR3" for r in uploader.records)


def test_on_peut_choisir_le_fichier_de_reglages(tmp_path: Path):
    from reserve_import.cli import load_config

    settings = tmp_path / "test.ini"
    settings.write_text("[serveur]\nadresse = https://test.exemple/\ncle = abc\n", encoding="utf-8")
    config = load_config(settings)
    assert (config.url, config.token, config.access_client_id) == ("https://test.exemple/", "abc", None)
