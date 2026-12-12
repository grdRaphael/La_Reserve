/**
 * Le tri de l'app traduit en fichiers XMP pour Lightroom (ticket n°47). Un fichier .xmp posé
 * à côté d'un RAW (même nom) est lu par Lightroom Classic à l'import, et par Bridge, Capture One
 * ou darktable. L'original n'est jamais touché.
 *
 * Correspondance :
 * - coup de cœur → étoiles (Waouh 5, Belle 4, Bof 2, Nulle 1) ;
 * - photo gardée → drapeau « Retenue », photo écartée → drapeau « Rejetée » (xmpDM:pick, lu par
 *   Lightroom Classic depuis la version 13.2) ;
 * - catégorie, sujets, usages et autres tags → mots-clés rangés sous « La Réserve »
 *   (« La Réserve|Animaux|Lion »). Les mots-clés passent aussi sur le téléphone par la
 *   synchronisation d'Adobe, contrairement aux labels de couleur, dont le nom dépend en plus de
 *   la langue de Lightroom : on n'en écrit pas.
 */
import type { BackupRow, BackupTable } from '../../../shared/backup'
import { CATEGORIES } from '../../../shared/catalog'
import type { Usage } from '../../../shared/constants'
import { USAGE_LABELS } from '../../../shared/usageRules'

export const ROOT_KEYWORD = 'La Réserve'
/** Marque nos fichiers .xmp, pour savoir lesquels l'app peut mettre à jour. */
export const RESERVE_NAMESPACE = 'http://ns.la-reserve.app/1.0/'

/** Ce que l'app sait d'une photo, prêt à écrire dans Lightroom. */
export type Decision = {
  id: string
  sourcePath: string
  sourceFormat: string
  status: 'to_sort' | 'sorted' | 'rejected'
  love: number | null
  sharpness: number | null
  category: string | null
  /** Les tags posés, avec leur famille (sujet, défaut, ambiance, tag libre). */
  tags: { kind: string; label: string; category: string | null }[]
  usages: Usage[]
}

export const LOVE_STARS: Record<number, number> = { 4: 5, 3: 4, 2: 2, 1: 1 }
const LOVE_LABELS: Record<number, string> = { 1: 'Nulle', 2: 'Bof', 3: 'Belle', 4: 'Waouh' }
const SHARPNESS_LABELS: Record<number, string> = { 1: 'Flou raté', 2: 'Flou joli', 3: 'Nette' }
const KIND_FOLDERS: Record<string, string> = { defect: 'Défauts', mood: 'Ambiances', free: 'Tags' }

export const NEEDED_TABLES: BackupTable[] = ['tag', 'photo', 'photo_tag', 'photo_usage']

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value))
const numberOrNull = (value: unknown) => (typeof value === 'number' ? value : null)

/** Les décisions de toutes les photos, à partir des tables de la base (celles de la sauvegarde). */
export function decisionsFromTables(
  tables: Pick<Record<BackupTable, BackupRow[]>, 'tag' | 'photo' | 'photo_tag' | 'photo_usage'>,
): Decision[] {
  const tags = new Map(tables.tag.map((row) => [text(row.id), row]))
  const tagsByPhoto = new Map<string, Decision['tags']>()
  for (const link of tables.photo_tag) {
    const tag = tags.get(text(link.tag_id))
    if (!tag || tag.hidden === 1) continue
    const list = tagsByPhoto.get(text(link.photo_id)) ?? []
    list.push({
      kind: text(tag.kind),
      label: text(tag.label),
      category: tag.category ? text(tag.category) : null,
    })
    tagsByPhoto.set(text(link.photo_id), list)
  }
  const usages = new Map<string, Usage[]>()
  for (const row of tables.photo_usage) {
    if (!row.enabled) continue
    const list = usages.get(text(row.photo_id)) ?? []
    list.push(text(row.usage) as Usage)
    usages.set(text(row.photo_id), list)
  }
  return tables.photo
    .map((row) => ({
      id: text(row.id),
      sourcePath: text(row.source_path),
      sourceFormat: text(row.source_format),
      status: text(row.status) as Decision['status'],
      love: numberOrNull(row.love),
      sharpness: numberOrNull(row.sharpness),
      category: row.category ? text(row.category) : null,
      tags: tagsByPhoto.get(text(row.id)) ?? [],
      usages: usages.get(text(row.id)) ?? [],
    }))
    .sort((a, b) => (a.sourcePath < b.sourcePath ? -1 : a.sourcePath > b.sourcePath ? 1 : 0))
}

const categoryLabel = (id: string | null) => CATEGORIES.find((c) => c.id === id)?.label ?? null

/** Les mots-clés d'une photo, en arbre (« La Réserve|Animaux|Lion »), sans doublon. */
export function keywordPaths(decision: Decision): string[] {
  const paths = new Set<string>()
  const add = (...parts: (string | null)[]) => {
    const clean = parts
      .filter((part): part is string => Boolean(part))
      .map((part) => part.replace(/\|/g, '/'))
    if (clean.length) paths.add([ROOT_KEYWORD, ...clean].join('|'))
  }
  if (decision.status === 'rejected') add('Écartée')
  const category = categoryLabel(decision.category)
  if (category) add(category)
  for (const tag of decision.tags) {
    if (tag.kind === 'subject') add(categoryLabel(tag.category) ?? 'Sujets', tag.label)
    else add(KIND_FOLDERS[tag.kind] ?? 'Tags', tag.label)
  }
  for (const usage of decision.usages) add('Usages', USAGE_LABELS[usage]?.label ?? usage)
  if (decision.love) add('Coup de cœur', LOVE_LABELS[decision.love] ?? null)
  if (decision.sharpness) add('Netteté', SHARPNESS_LABELS[decision.sharpness] ?? null)
  return [...paths]
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Une photo a quelque chose à dire à Lightroom : elle a été triée ou écartée. */
export function hasDecision(decision: Decision): boolean {
  return decision.status !== 'to_sort'
}

/** Lightroom ne lit un .xmp séparé qu'à côté d'un RAW (pour un JPG, il lit l'intérieur du fichier). */
export function hasRaw(decision: Decision): boolean {
  return decision.sourceFormat.startsWith('CR3')
}

/** Le contenu du fichier .xmp d'une photo. */
export function buildXmp(decision: Decision): string {
  const attributes = [`reserve:PhotoId="${escapeXml(decision.id)}"`]
  const stars = decision.love ? LOVE_STARS[decision.love] : undefined
  if (decision.status === 'rejected') {
    attributes.push('xmpDM:pick="-1"', 'xmpDM:good="false"')
  } else if (decision.status === 'sorted') {
    attributes.push('xmpDM:pick="1"', 'xmpDM:good="true"')
  }
  if (stars && decision.status !== 'rejected') attributes.push(`xmp:Rating="${stars}"`)

  const paths = keywordPaths(decision)
  // Mots-clés simples (pour les logiciels qui ignorent l'arbre) : chaque mot, sans « La Réserve ».
  const flat = [...new Set(paths.flatMap((path) => path.split('|').slice(1)))]
  const bag = (items: string[]) =>
    items.length
      ? `<rdf:Bag>\n${items.map((item) => `     <rdf:li>${escapeXml(item)}</rdf:li>`).join('\n')}\n    </rdf:Bag>`
      : ''

  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="La Réserve">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:lr="http://ns.adobe.com/lightroom/1.0/"
    xmlns:reserve="${RESERVE_NAMESPACE}"
    ${attributes.join('\n    ')}>${
      paths.length
        ? `
   <dc:subject>
    ${bag(flat)}
   </dc:subject>
   <lr:hierarchicalSubject>
    ${bag(paths)}
   </lr:hierarchicalSubject>`
        : ''
    }
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>
`
}

/**
 * Un .xmp écrit par l'app et pas encore repris par Lightroom : on peut le remplacer. Dès que
 * Lightroom y a écrit ses réglages de retouche (« crs: »), on n'y touche plus.
 */
export function isOurXmp(content: string): boolean {
  return content.includes(RESERVE_NAMESPACE) && !/\bcrs:/.test(content)
}

/** Le nom du .xmp d'une photo : celui de l'original, en minuscules pour l'extension. */
export function xmpPath(sourcePath: string): string {
  return `${sourcePath}.xmp`
}

type FetchPage = (table: BackupTable, after: number) => Promise<{ rows: BackupRow[]; next: number | null }>

/** Les décisions de toutes les photos, lues en ligne table par table. */
export async function loadDecisions(fetchPage: FetchPage): Promise<Decision[]> {
  const tables = {} as Record<BackupTable, BackupRow[]>
  for (const table of NEEDED_TABLES) {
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
  return decisionsFromTables(tables)
}
