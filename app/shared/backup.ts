/**
 * Sauvegardes (ticket n°27). Une sauvegarde est la copie de toutes les tables de la base,
 * ligne par ligne, telle quelle : on peut la réimporter pour tout remettre en état.
 */

/** Tables sauvegardées, dans l'ordre où on les réimporte (les tags avant les photos taguées…). */
export const BACKUP_TABLES = [
  'tag',
  'photo',
  'photo_tag',
  'photo_suggestion',
  'photo_usage',
  'progress',
  'game_state',
  'event',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]

export type BackupRow = Record<string, string | number | null>

export type Backup = {
  app: 'la-reserve'
  version: 1
  createdAt: string
  tables: Record<BackupTable, BackupRow[]>
}

/** Une page de lignes d'une table (GET /api/export/:table). */
export type ExportPage = {
  rows: BackupRow[]
  /** À renvoyer en `after` pour la page suivante (vide s'il n'y en a plus). */
  next: number | null
}

/** Une sauvegarde stockée dans R2 (GET /api/backups). */
export type BackupInfo = { name: string; size: number; uploadedAt: string }

/** Nom d'une sauvegarde : sa date, par exemple « 2026-11-29.json.gz ». */
export const BACKUP_NAME = /^\d{4}-\d{2}-\d{2}\.json\.gz$/

/** Nombre de sauvegardes gardées (environ trois mois à raison d'une par semaine). */
export const BACKUPS_KEPT = 12

/** Une sauvegarde automatique est faite si la dernière a plus de 7 jours. */
export const BACKUP_EVERY_MS = 7 * 24 * 60 * 60 * 1000
/**
 * Copie hors du serveur (revue qualité, lot 1) : les sauvegardes automatiques restent chez
 * Cloudflare, avec la base. Une fois par mois, l'app rappelle d'en télécharger une ailleurs.
 */
export const OFFSITE_EVERY_MS = 30 * 24 * 60 * 60 * 1000

export function backupName(date: Date): string {
  return `${date.toISOString().slice(0, 10)}.json.gz`
}
