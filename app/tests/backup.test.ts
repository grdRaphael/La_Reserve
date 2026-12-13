import { gunzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SortEvent } from '../shared/api'
import {
  BACKUP_EVERY_MS,
  BACKUP_TABLES,
  BACKUPS_KEPT,
  type Backup,
  type BackupInfo,
  type BackupTable,
  type ExportPage,
  OFFSITE_EVERY_MS,
} from '../shared/backup'
import { backupDue, backupToCsv, collectBackup, gzipJson, offsiteDue } from '../src/lib/exportData'
import { createTestApi } from './fake-cloudflare'

type Api = ReturnType<typeof createTestApi>
let api: Api
let counter = 0

function event(e: Record<string, unknown> & { type: SortEvent['type']; photoId: string }): SortEvent {
  counter += 1
  return {
    id: `00000000-0000-4000-a000-${String(counter).padStart(12, '0')}`,
    createdAt: 1_795_000_000_000 + counter,
    ...e,
  } as SortEvent
}

/** Une petite base réaliste : sujets, 5 photos, un tag créé, des photos triées et écartées. */
async function fillDatabase() {
  await api.json('POST', '/api/import/catalog', {}, api.asImporter)
  const photos = [1, 2, 3, 4, 5].map((n) => ({
    id: `photo-000${n}`,
    sourcePath: `2024/2024_10_15_EC Lions Zebra/IMG_${n}`,
    sourceFormat: 'CR3+JPG',
    sourceSize: 1000 + n,
    folder: '2024_10_15_EC Lions Zebra',
    takenAt: `2024-10-15T07:1${n}:00`,
    width: 6000,
    height: 4000,
    thumbKey: `thumb/p${n}.webp`,
    displayKey: `display/p${n}.webp`,
  }))
  await api.json('POST', '/api/import/photos', { photos }, api.asImporter)
  const created = await api.json('POST', '/api/tags', { label: 'Barrière; "grillage"', kind: 'defect' })
  const barriere = ((await created.json()) as { tag: { id: string } }).tag.id
  await api.json('POST', '/api/events', {
    events: [
      event({ type: 'photo.categorize', photoId: 'photo-0001', category: 'animals' }),
      event({ type: 'photo.tag', photoId: 'photo-0001', tagId: 'lion' }),
      event({ type: 'photo.tag', photoId: 'photo-0001', tagId: barriere }),
      event({ type: 'photo.rate', photoId: 'photo-0001', love: 4, sharpness: 2 }),
      event({ type: 'photo.usage', photoId: 'photo-0001', usage: 'insta', enabled: true, forced: false }),
      event({ type: 'photo.usage', photoId: 'photo-0001', usage: 'expo', enabled: false, forced: false }),
      event({ type: 'photo.complete', photoId: 'photo-0001' }),
      event({ type: 'photo.reject', photoId: 'photo-0002' }),
    ],
  })
}

/** Lecture des pages comme le fait l'app, mais à travers l'API de test. */
const fetchPage = (pageSize: number) => async (table: BackupTable, after: number) =>
  (await (await api.request(`/api/export/${table}?after=${after}&limit=${pageSize}`)).json()) as ExportPage

/** Contenu d'une sauvegarde, indépendamment de l'ordre des lignes. */
function canonical(backup: Backup) {
  return Object.fromEntries(
    BACKUP_TABLES.map((table) => [table, backup.tables[table].map((row) => JSON.stringify(row)).sort()]),
  )
}

beforeEach(async () => {
  api = createTestApi()
  await fillDatabase()
})

describe('export page par page (ticket n°27)', () => {
  it('rassemble toutes les lignes de toutes les tables, même par toutes petites pages', async () => {
    const big = await collectBackup(fetchPage(1000))
    const small = await collectBackup(fetchPage(2))
    expect(big.tables.photo).toHaveLength(5)
    expect(big.tables.event).toHaveLength(8)
    expect(canonical(small)).toEqual(canonical(big))
  })

  it('refuse une table inconnue', async () => {
    expect((await api.request('/api/export/sqlite_master')).status).toBe(404)
  })
})

describe('restauration', () => {
  it('remet la base exactement dans l’état de la sauvegarde', async () => {
    const before = await collectBackup(fetchPage(500))
    // Une erreur de manipulation efface tout…
    await api.request('/api/import/restore/wipe', { method: 'POST', headers: api.asImporter })
    expect((await collectBackup(fetchPage(500))).tables.photo).toHaveLength(0)

    // … et la sauvegarde remet tout en place, table par table, par paquets.
    for (const table of BACKUP_TABLES) {
      const rows = before.tables[table]
      for (let start = 0; start < rows.length; start += 3) {
        const res = await api.json(
          'POST',
          `/api/import/restore/${table}`,
          { rows: rows.slice(start, start + 3) },
          api.asImporter,
        )
        expect(res.status).toBe(200)
      }
    }
    expect(canonical(await collectBackup(fetchPage(500)))).toEqual(canonical(before))
  })

  it('n’est possible qu’avec la clé du script, et refuse des colonnes inconnues', async () => {
    expect((await api.request('/api/import/restore/wipe', { method: 'POST' })).status).toBe(401)
    const res = await api.json('POST', '/api/import/restore/tag', { rows: [{ pirate: 1 }] }, api.asImporter)
    expect(res.status).toBe(400)
  })
})

describe('sauvegardes rangées en ligne', () => {
  it('range une sauvegarde compressée, la relit, et ne garde que les 12 dernières', async () => {
    const backup = await collectBackup(fetchPage(500))
    const gz = new Uint8Array(await (await gzipJson(backup)).arrayBuffer())
    for (let day = 1; day <= BACKUPS_KEPT + 2; day++) {
      const name = `2026-12-${String(day).padStart(2, '0')}.json.gz`
      const res = await api.request(`/api/backups/${name}`, { method: 'PUT', body: gz })
      expect(res.status).toBe(201)
    }
    const { backups } = (await (await api.request('/api/backups')).json()) as { backups: BackupInfo[] }
    expect(backups).toHaveLength(BACKUPS_KEPT)
    expect(backups[0]?.name).toBe('2026-12-14.json.gz')

    const downloaded = await api.request('/api/backups/2026-12-14.json.gz')
    const restored = JSON.parse(gunzipSync(Buffer.from(await downloaded.arrayBuffer())).toString()) as Backup
    expect(canonical(restored)).toEqual(canonical(backup))
  })

  it('refuse un nom de fichier qui n’est pas une date', async () => {
    expect((await api.request('/api/backups/..%2Fphotos.json.gz', { method: 'PUT', body: 'x' })).status).toBe(
      400,
    )
  })

  it('fait la sauvegarde automatique seulement si la dernière a plus de 7 jours', () => {
    const now = Date.UTC(2026, 11, 20)
    const recent = { name: 'x', size: 1, uploadedAt: new Date(now - BACKUP_EVERY_MS / 2).toISOString() }
    const old = { ...recent, uploadedAt: new Date(now - BACKUP_EVERY_MS - 1).toISOString() }
    expect(backupDue([], now)).toBe(true)
    expect(backupDue([recent], now)).toBe(false)
    expect(backupDue([old], now)).toBe(true)
  })

  it('rappelle de télécharger une copie hors du serveur au moins une fois par mois', () => {
    const now = Date.UTC(2026, 11, 20)
    expect(offsiteDue(null, now)).toBe(true)
    expect(offsiteDue('pas une date', now)).toBe(true)
    expect(offsiteDue(new Date(now - OFFSITE_EVERY_MS / 2).toISOString(), now)).toBe(false)
    expect(offsiteDue(new Date(now - OFFSITE_EVERY_MS).toISOString(), now)).toBe(true)
  })
})

describe('export CSV (lisible dans Excel)', () => {
  it('une ligne par photo, avec sujets, tags, appréciation et usages, en français', async () => {
    const csv = backupToCsv(await collectBackup(fetchPage(500)))
    expect(csv.startsWith('﻿')).toBe(true)
    const lines = csv.slice(1).trim().split('\r\n')
    expect(lines[0]).toBe(
      'Fichier;Dossier;Date de prise de vue;État;Catégorie;Sujets;Autres tags;Coup de cœur;Netteté;Expo;Insta;Archive',
    )
    expect(lines).toHaveLength(6)
    expect(lines[1]).toBe(
      '2024/2024_10_15_EC Lions Zebra/IMG_1;2024_10_15_EC Lions Zebra;2024-10-15T07:11:00;Triée;Animaux;Lion;"Barrière; ""grillage""";Waouh;Flou joli;;oui;',
    )
    expect(lines[2]).toContain(';Écartée;')
  })
})
