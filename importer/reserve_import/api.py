"""Échanges avec l'API de La Réserve (routes /api/import, protégées par la clé du script)."""

from __future__ import annotations

import time
from dataclasses import dataclass
from urllib.parse import quote

import requests

from . import __version__

RETRIES = 4


class ApiError(RuntimeError):
    pass


@dataclass
class ApiConfig:
    url: str
    token: str
    #: Jeton de service Cloudflare Access (quand la connexion privée sera activée, ticket n°11).
    access_client_id: str | None = None
    access_client_secret: str | None = None


class ApiClient:
    def __init__(self, config: ApiConfig, session: requests.Session | None = None):
        self.base = config.url.rstrip("/") + "/api/import"
        self.session = session or requests.Session()
        self.session.headers.update(
            {
                "Authorization": f"Bearer {config.token}",
                "User-Agent": f"reserve-import/{__version__}",
            }
        )
        if config.access_client_id and config.access_client_secret:
            self.session.headers.update(
                {
                    "CF-Access-Client-Id": config.access_client_id,
                    "CF-Access-Client-Secret": config.access_client_secret,
                }
            )

    def _request(self, method: str, path: str, **kwargs) -> requests.Response:
        """Requête avec nouvelles tentatives (réseau coupé, serveur momentanément indisponible)."""
        last_error: Exception | None = None
        for attempt in range(RETRIES):
            try:
                response = self.session.request(method, self.base + path, timeout=120, **kwargs)
            except requests.RequestException as err:
                last_error = err
            else:
                if response.status_code == 507:
                    raise ApiError(
                        "La place réservée aux photos est pleine : l'import s'arrête pour rester gratuit."
                    )
                if response.status_code < 500 and response.status_code != 429:
                    if not response.ok:
                        raise ApiError(f"{method} {path} → {response.status_code} {response.text[:300]}")
                    return response
                last_error = ApiError(f"{method} {path} → {response.status_code}")
            time.sleep(2**attempt)
        raise ApiError(f"Le serveur ne répond pas ({last_error})")

    def update_catalog(self) -> int:
        return int(self._request("POST", "/catalog").json()["subjects"])

    def known_photos(self) -> dict[str, dict]:
        """Photos déjà en ligne, par identifiant."""
        photos = self._request("GET", "/photos").json()["photos"]
        return {photo["id"]: photo for photo in photos}

    def put_file(self, key: str, data: bytes, content_type: str = "image/webp") -> None:
        self._request("PUT", "/files/" + quote(key), data=data, headers={"Content-Type": content_type})

    def restore_wipe(self) -> None:
        """Restauration, étape 1 : vide toutes les tables en ligne."""
        self._request("POST", "/restore/wipe")

    def restore_rows(self, table: str, rows: list[dict]) -> None:
        """Restauration, étape 2 : réinsère un paquet de lignes d'une table."""
        self._request("POST", f"/restore/{table}", json={"rows": rows})

    def register(self, records: list[dict]) -> dict:
        """Crée ou met à jour les fiches (100 au plus par appel)."""
        created = updated = 0
        for start in range(0, len(records), 100):
            result = self._request("POST", "/photos", json={"photos": records[start : start + 100]}).json()
            created += result["created"]
            updated += result["updated"]
        return {"created": created, "updated": updated}
