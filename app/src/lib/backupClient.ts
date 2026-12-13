import type { BackupInfo, BackupTable, ExportPage } from '../../shared/backup'
import { apiGet } from './api'
import { backupDue, backupName, backupToCsv, collectBackup, gzipJson } from './exportData'

export const fetchPage = (table: BackupTable, after: number) =>
  apiGet<ExportPage>(`/api/export/${table}?after=${after}&limit=500`)

/** Propose un fichier au téléchargement (export manuel). */
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const today = () => new Date().toISOString().slice(0, 10)

/** Export CSV : une ligne par photo, à ouvrir dans Excel ou Numbers. */
export async function exportCsv(): Promise<void> {
  const backup = await collectBackup(fetchPage)
  download(new Blob([backupToCsv(backup)], { type: 'text/csv;charset=utf-8' }), `la-reserve-${today()}.csv`)
}

/** Où l'app retient la date du dernier téléchargement de la sauvegarde complète (cet appareil). */
const LAST_DOWNLOAD_KEY = 'reserve:last-full-backup'

/** Date (ISO) du dernier téléchargement de la sauvegarde complète sur cet appareil, ou null. */
export function lastFullDownload(): string | null {
  try {
    return localStorage.getItem(LAST_DOWNLOAD_KEY)
  } catch {
    return null
  }
}

/** Export JSON : la sauvegarde complète, réimportable. Retient la date, pour le rappel mensuel. */
export async function exportJson(): Promise<void> {
  const backup = await collectBackup(fetchPage)
  download(new Blob([JSON.stringify(backup)], { type: 'application/json' }), `la-reserve-${today()}.json`)
  try {
    localStorage.setItem(LAST_DOWNLOAD_KEY, new Date().toISOString())
  } catch {
    // Stockage indisponible : le rappel restera affiché, sans autre conséquence.
  }
}

/**
 * Sauvegarde automatique de la semaine : faite au lancement de l'app si la dernière a plus
 * de 7 jours, puis rangée en ligne (les 12 dernières sont gardées). Silencieuse : un échec
 * sera simplement retenté au prochain lancement. Elle reste chez Cloudflare, comme la base :
 * d'où le rappel mensuel de télécharger une copie (voir offsiteDue).
 */
export async function autoBackup(): Promise<'done' | 'not-needed' | 'failed'> {
  try {
    const { backups } = await apiGet<{ backups: BackupInfo[] }>('/api/backups')
    if (!backupDue(backups)) return 'not-needed'
    const backup = await collectBackup(fetchPage)
    const res = await fetch(`/api/backups/${backupName(new Date())}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/gzip' },
      body: await gzipJson(backup),
    })
    return res.ok ? 'done' : 'failed'
  } catch {
    return 'failed'
  }
}
