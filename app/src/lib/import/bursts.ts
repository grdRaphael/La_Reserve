/** Regroupe les photos d'une même rafale (ticket n°33), comme le script (bursts.py). */

import { hashDistance } from './measure'
import { byCodePoint } from './scan'

/** Deux photos du même dossier prises à moins de 2 s d'écart… */
export const MAX_GAP_SECONDS = 2
/** … et presque identiques (au plus 6 bits d'écart sur 64) font partie de la même rafale. */
export const MAX_HASH_DISTANCE = 6

export type BurstCandidate = { id: string; folder: string; takenAt: string | null; visualHash: string | null }

function seconds(takenAt: string | null): number | null {
  if (!takenAt) return null
  // Les centièmes de l'appareil (« .26 ») deviennent des millièmes (« .260 »).
  const iso = takenAt.replace(/\.(\d+)$/, (_, digits: string) => `.${`${digits}00`.slice(0, 3)}`)
  const time = Date.parse(`${iso}Z`)
  return Number.isNaN(time) ? null : time / 1000
}

/**
 * Identifiant de rafale pour chaque photo qui en fait partie : celui de la première photo
 * de la rafale. Une photo seule n'a pas d'identifiant de rafale.
 */
export function assignBursts(photos: BurstCandidate[]): Map<string, string> {
  const dated = photos
    .map((photo) => ({ photo, time: seconds(photo.takenAt) }))
    .filter((item): item is { photo: BurstCandidate; time: number } => item.time !== null)
    .sort((a, b) => byCodePoint(a.photo.folder, b.photo.folder) || a.time - b.time)

  const groups: BurstCandidate[][] = []
  let previous: { photo: BurstCandidate; time: number } | null = null
  for (const item of dated) {
    const same =
      previous !== null &&
      previous.photo.folder === item.photo.folder &&
      item.time - previous.time <= MAX_GAP_SECONDS &&
      previous.photo.visualHash !== null &&
      item.photo.visualHash !== null &&
      hashDistance(previous.photo.visualHash, item.photo.visualHash) <= MAX_HASH_DISTANCE
    if (same) groups[groups.length - 1]?.push(item.photo)
    else groups.push([item.photo])
    previous = item
  }

  const bursts = new Map<string, string>()
  for (const group of groups) {
    const first = group[0]
    if (group.length > 1 && first) for (const member of group) bursts.set(member.id, first.id)
  }
  return bursts
}
