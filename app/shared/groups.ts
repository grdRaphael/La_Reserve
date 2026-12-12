/**
 * Photos d'une même scène (tickets n°33 et 34) : rafales et séries.
 *
 * Sur les vraies photos, l'empreinte visuelle ne suffit pas : un léger recadrage ou un
 * animal qui bouge la change autant que deux photos sans rapport. L'heure, elle, ne trompe
 * pas : deux photos du même dossier prises à moins de 30 s d'écart montrent la même scène.
 * Un groupe s'arrête au bout de 2 minutes, pour qu'une longue séance ne fasse pas un seul bloc.
 */

/** Au plus 30 s entre deux photos qui se suivent… */
export const GROUP_GAP_SECONDS = 30
/** … et au plus 2 minutes entre la première et la dernière photo du groupe. */
export const GROUP_MAX_SECONDS = 120

export type GroupCandidate = { id: string; folder: string; takenAt: string | null }

/** Ordre stable, indépendant de la langue (comme le script). */
function byCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Secondes depuis 1970 d'une heure locale de l'appareil (« 2024-10-18T19:26:50.79 »). */
export function secondsOf(takenAt: string | null): number | null {
  if (!takenAt) return null
  // Les centièmes de l'appareil (« .79 ») deviennent des millièmes (« .790 »).
  const iso = takenAt.replace(/\.(\d+)$/, (_, digits: string) => `.${`${digits}00`.slice(0, 3)}`)
  const time = Date.parse(`${iso}Z`)
  return Number.isNaN(time) ? null : time / 1000
}

/**
 * Identifiant de groupe pour chaque photo qui en fait partie : celui de la première photo
 * du groupe. Une photo seule, ou sans heure de prise de vue, n'a pas de groupe.
 */
export function assignGroups(photos: GroupCandidate[]): Map<string, string> {
  const dated = photos
    .map((photo) => ({ photo, time: secondsOf(photo.takenAt) }))
    .filter((item): item is { photo: GroupCandidate; time: number } => item.time !== null)
    .sort(
      (a, b) =>
        byCodePoint(a.photo.folder, b.photo.folder) || a.time - b.time || byCodePoint(a.photo.id, b.photo.id),
    )

  const groups: { start: number; members: GroupCandidate[] }[] = []
  let previous: { photo: GroupCandidate; time: number } | null = null
  for (const item of dated) {
    const current = groups.at(-1)
    const together =
      previous !== null &&
      current !== undefined &&
      previous.photo.folder === item.photo.folder &&
      item.time - previous.time <= GROUP_GAP_SECONDS &&
      item.time - current.start <= GROUP_MAX_SECONDS
    if (together) current.members.push(item.photo)
    else groups.push({ start: item.time, members: [item.photo] })
    previous = item
  }

  const ids = new Map<string, string>()
  for (const { members } of groups) {
    const first = members[0]
    if (members.length > 1 && first) for (const member of members) ids.set(member.id, first.id)
  }
  return ids
}
