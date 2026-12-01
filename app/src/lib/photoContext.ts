const MONTHS = [
  'JANV.',
  'FÉVR.',
  'MARS',
  'AVR.',
  'MAI',
  'JUIN',
  'JUIL.',
  'AOÛT',
  'SEPT.',
  'OCT.',
  'NOV.',
  'DÉC.',
]

/**
 * Ligne de contexte sous le titre de l'écran de tri (ticket n°30) : la date de prise de vue
 * et le dossier d'origine, par exemple « 15 OCT. 2024 · EC Lions Zebra ». La date en tête
 * du nom de dossier (« 2024_10_15_… ») n'est pas répétée.
 */
export function photoContext(photo: { takenAt: string | null; folder: string }): string {
  const parts: string[] = []
  const date = photo.takenAt ? new Date(photo.takenAt) : null
  if (date && !Number.isNaN(date.getTime())) {
    parts.push(`${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`)
  }
  const lastFolder = photo.folder.split(/[\\/]/).filter(Boolean).at(-1) ?? ''
  const place = lastFolder
    .replace(/^\d{4}[_-]\d{2}[_-]\d{2}[_ -]*/, '')
    .replace(/_/g, ' ')
    .trim()
  if (place) parts.push(place)
  return parts.join(' · ')
}
