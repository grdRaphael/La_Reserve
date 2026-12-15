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

type Shot = { takenAt: string | null; folder: string }

/** La date de prise de vue : « 15 OCT. 2024 », ou rien si on ne la connaît pas. */
export function photoDate(photo: Shot): string {
  const date = photo.takenAt ? new Date(photo.takenAt) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

/** La sortie : le nom du dossier d'origine, sans sa date (« 2024_10_15_EC Lions » → « EC Lions »). */
export function photoPlace(photo: Shot): string {
  const lastFolder = photo.folder.split(/[\\/]/).filter(Boolean).at(-1) ?? ''
  return lastFolder
    .replace(/^\d{4}[_-]\d{2}[_-]\d{2}[_ -]*/, '')
    .replace(/_/g, ' ')
    .trim()
}

/**
 * Ligne de contexte sous le titre de l'écran de tri (ticket n°30) : la date de prise de vue
 * et le dossier d'origine, par exemple « 15 OCT. 2024 · EC Lions Zebra ».
 */
export function photoContext(photo: Shot): string {
  return [photoDate(photo), photoPlace(photo)].filter(Boolean).join(' · ')
}
