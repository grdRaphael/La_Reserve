"""Regroupe les photos d'une même rafale (ticket n°33)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from .images import hash_distance

#: Deux photos du même dossier prises à moins de 2 s d'écart…
MAX_GAP_SECONDS = 2.0
#: … et presque identiques (au plus 6 bits d'écart sur 64) font partie de la même rafale.
#: Mesuré sur l'échantillon réel : 0 à 2 bits dans une rafale, 9 pour un recadrage, 23 et plus sinon.
MAX_HASH_DISTANCE = 6


@dataclass
class BurstCandidate:
    id: str
    folder: str
    taken_at: str | None
    visual_hash: str


def _parse(taken_at: str | None) -> datetime | None:
    if not taken_at:
        return None
    try:
        return datetime.fromisoformat(taken_at)
    except ValueError:
        return None


def assign_bursts(photos: list[BurstCandidate]) -> dict[str, str]:
    """
    Identifiant de rafale pour chaque photo qui en fait partie : celui de la première photo
    de la rafale. Une photo seule n'a pas d'identifiant de rafale.
    """
    dated = [(p, _parse(p.taken_at)) for p in photos]
    ordered = sorted(((p, t) for p, t in dated if t is not None), key=lambda item: (item[0].folder, item[1]))

    groups: list[list[BurstCandidate]] = []
    previous: tuple[BurstCandidate, datetime] | None = None
    for photo, taken in ordered:
        if (
            previous is not None
            and previous[0].folder == photo.folder
            and (taken - previous[1]).total_seconds() <= MAX_GAP_SECONDS
            and hash_distance(previous[0].visual_hash, photo.visual_hash) <= MAX_HASH_DISTANCE
        ):
            groups[-1].append(photo)
        else:
            groups.append([photo])
        previous = (photo, taken)

    return {member.id: group[0].id for group in groups if len(group) > 1 for member in group}
