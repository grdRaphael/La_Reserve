import gzip
import json
from pathlib import Path

import pytest

from reserve_import.restore import TABLES, read_backup, restore


class FakeClient:
    def __init__(self):
        self.calls: list[tuple] = []

    def restore_wipe(self):
        self.calls.append(("wipe",))

    def restore_rows(self, table, rows):
        self.calls.append(("rows", table, len(rows)))


def backup(photos: int) -> dict:
    return {
        "app": "la-reserve",
        "version": 1,
        "createdAt": "2026-11-29T10:00:00Z",
        "tables": {"photo": [{"id": f"p{i}"} for i in range(photos)], "tag": [{"id": "lion"}]},
    }


def test_lit_une_sauvegarde_compressee_ou_non(tmp_path: Path):
    plain = tmp_path / "s.json"
    plain.write_text(json.dumps(backup(2)))
    packed = tmp_path / "s.json.gz"
    packed.write_bytes(gzip.compress(json.dumps(backup(3)).encode()))
    assert len(read_backup(plain)["tables"]["photo"]) == 2
    assert len(read_backup(packed)["tables"]["photo"]) == 3


def test_refuse_un_fichier_qui_n_est_pas_une_sauvegarde(tmp_path: Path):
    other = tmp_path / "autre.json"
    other.write_text('{"hello": 1}')
    with pytest.raises(ValueError):
        read_backup(other)


def test_vide_puis_reinsere_chaque_table_dans_l_ordre_par_paquets():
    client = FakeClient()
    counts = restore(client, backup(450))
    assert client.calls[0] == ("wipe",)
    rows = [call for call in client.calls if call[0] == "rows"]
    assert [call[1] for call in rows] == ["tag", "photo", "photo", "photo"]
    assert [call[2] for call in rows if call[1] == "photo"] == [200, 200, 50]
    assert counts["photo"] == 450 and set(counts) == set(TABLES)
