import {
  BACKUP_EVERY_MS,
  BACKUP_TABLES,
  type Backup,
  type BackupInfo,
  type BackupRow,
  type BackupTable,
  backupName,
  type ExportPage,
  OFFSITE_EVERY_MS,
} from '../../shared/backup'
import { CATEGORIES } from '../../shared/catalog'

export type FetchPage = (table: BackupTable, after: number) => Promise<ExportPage>

/** Toute la base, table par table et page par page (chaque requête reste légère). */
export async function collectBackup(fetchPage: FetchPage, now = new Date()): Promise<Backup> {
  const tables = {} as Record<BackupTable, BackupRow[]>
  for (const table of BACKUP_TABLES) {
    const rows: BackupRow[] = []
    let after = 0
    for (;;) {
      const page = await fetchPage(table, after)
      rows.push(...page.rows)
      if (page.next === null) break
      after = page.next
    }
    tables[table] = rows
  }
  return { app: 'la-reserve', version: 1, createdAt: now.toISOString(), tables }
}

const LOVE = ['', 'Nulle', 'Bof', 'Belle', 'Waouh']
const SHARPNESS = ['', 'Flou raté', 'Flou joli', 'Nette']
const STATUS: Record<string, string> = { to_sort: 'À trier', sorted: 'Triée', rejected: 'Écartée' }

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Copie lisible dans Excel ou Numbers : une ligne par photo, avec ses tags, son
 * appréciation et ses usages. Séparateur « ; » et accents gérés pour un Excel français.
 * Ce n'est qu'une copie : la base en ligne reste la référence.
 */
export function backupToCsv(backup: Backup): string {
  const tags = new Map(backup.tables.tag.map((row) => [String(row.id), row]))
  const tagsByPhoto = new Map<string, BackupRow[]>()
  for (const link of backup.tables.photo_tag) {
    const tag = tags.get(String(link.tag_id))
    if (!tag) continue
    const list = tagsByPhoto.get(String(link.photo_id)) ?? []
    list.push(tag)
    tagsByPhoto.set(String(link.photo_id), list)
  }
  const usages = new Map<string, Set<string>>()
  for (const usage of backup.tables.photo_usage) {
    if (!usage.enabled) continue
    const set = usages.get(String(usage.photo_id)) ?? new Set<string>()
    set.add(String(usage.usage))
    usages.set(String(usage.photo_id), set)
  }
  const categoryLabel = (id: unknown) => CATEGORIES.find((c) => c.id === id)?.label ?? ''

  const header = [
    'Fichier',
    'Dossier',
    'Date de prise de vue',
    'État',
    'Catégorie',
    'Sujets',
    'Autres tags',
    'Coup de cœur',
    'Netteté',
    'Expo',
    'Insta',
    'Archive',
  ]
  const lines = [header.join(';')]
  const photos = [...backup.tables.photo].sort((a, b) =>
    String(a.source_path).localeCompare(String(b.source_path)),
  )
  for (const photo of photos) {
    const id = String(photo.id)
    const photoTags = tagsByPhoto.get(id) ?? []
    const used = usages.get(id) ?? new Set<string>()
    lines.push(
      [
        photo.source_path,
        photo.folder,
        photo.taken_at,
        STATUS[String(photo.status)] ?? photo.status,
        categoryLabel(photo.category),
        photoTags
          .filter((tag) => tag.kind === 'subject')
          .map((tag) => tag.label)
          .join(', '),
        photoTags
          .filter((tag) => tag.kind !== 'subject')
          .map((tag) => tag.label)
          .join(', '),
        LOVE[Number(photo.love ?? 0)] ?? '',
        SHARPNESS[Number(photo.sharpness ?? 0)] ?? '',
        used.has('expo') ? 'oui' : '',
        used.has('insta') ? 'oui' : '',
        used.has('archive') ? 'oui' : '',
      ]
        .map(csvCell)
        .join(';'),
    )
  }
  // BOM : Excel reconnaît l'UTF-8 et affiche correctement les accents.
  return `﻿${lines.join('\r\n')}\r\n`
}

/** Compresse la sauvegarde (gzip) : quelques Mo deviennent quelques centaines de Ko. */
export async function gzipJson(value: unknown): Promise<Blob> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).blob()
}

/** Faut-il faire la sauvegarde automatique de la semaine ? */
export function backupDue(backups: BackupInfo[], now = Date.now()): boolean {
  const latest = backups[0]
  if (!latest) return true
  return now - new Date(latest.uploadedAt).getTime() >= BACKUP_EVERY_MS
}

/**
 * Faut-il rappeler de télécharger la sauvegarde complète ? Oui si aucune n'a été téléchargée
 * sur cet appareil, ou si la dernière a plus d'un mois (`lastDownload` : date ISO, ou null).
 */
export function offsiteDue(lastDownload: string | null, now = Date.now()): boolean {
  if (!lastDownload) return true
  const time = new Date(lastDownload).getTime()
  if (Number.isNaN(time)) return true
  return now - time >= OFFSITE_EVERY_MS
}

export { backupName }
