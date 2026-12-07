import type { TagDto } from '../../../shared/api'
import { CUSTOM_LABEL, type WheelFolder, type WheelNode, walkWheel } from '../../../shared/wheelConfig'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import type { Peek } from '../../lib/wheel'

/** Ce qu'on montre d'une bulle de la roue quand on la règle. */
export type NodeLook = {
  emoji: string
  label: string
  detail: string
  color: string
  /** Un dossier (ou « Mes tags ») : sa bulle est décorée (voir FolderDeco). */
  folder?: boolean
  /** Ses premières bulles. */
  peek?: Peek[]
  /** Tag qui n'existe plus (supprimé, masqué) : la bulle ne s'affiche pas au tri. */
  missing?: boolean
}

export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

/** Le petit message d'une bulle retirée : de son dossier, ou de la première roue. */
export const removedText = (label: string, folder?: string) =>
  `« ${label} » retiré de ${folder ? `« ${folder} »` : 'la roue'}`

/** « 5 dossiers · 23 tags » ; `extra` : les tags arrivés tout seuls. */
export function folderDetail(folder: WheelFolder, extra = 0): string {
  let folders = 0
  let tags = extra
  walkWheel(folder.children, (node) => {
    if (node.type === 'folder') folders += 1
    else if (node.type === 'subject' || node.type === 'tag') tags += 1
  })
  if (folders + tags === 0) return 'Vide'
  return [folders > 0 && plural(folders, 'dossier'), tags > 0 && plural(tags, 'tag')]
    .filter(Boolean)
    .join(' · ')
}

export function nodeLook(
  node: WheelNode,
  data: { subjects: SubjectOption[]; quickTags: TagDto[]; counts: Record<string, number> },
): NodeLook {
  if (node.type === 'folder') {
    return {
      emoji: node.emoji,
      label: node.label,
      color: node.color,
      detail: folderDetail(node),
      folder: true,
      peek: node.children
        .map((child) => nodeLook(child, data))
        .filter((look) => !look.missing)
        .slice(0, 8),
    }
  }
  if (node.type === 'tags') {
    return {
      emoji: '🏷️',
      label: CUSTOM_LABEL,
      color: '#9D7BD8',
      detail: plural(data.quickTags.length, 'tag'),
      folder: true,
      peek: data.quickTags
        .slice(0, 8)
        .map((tag) => ({ emoji: tag.emoji ?? '🏷️', color: tag.color ?? '#8D99AE' })),
    }
  }
  if (node.type === 'search') {
    return { emoji: '⌨️', label: 'Chercher', color: '#8D99AE', detail: 'Trouver un tag au clavier' }
  }
  const tag =
    node.type === 'subject'
      ? data.subjects.find((item) => item.id === node.id)
      : data.quickTags.find((item) => item.id === node.id)
  if (!tag) return { emoji: '❔', label: node.id, color: '#5A5470', detail: 'Tag supprimé', missing: true }
  const photos = 'photoCount' in tag && node.type === 'tag' ? Number(tag.photoCount) : data.counts[tag.id]
  return {
    emoji: tag.emoji ?? '🏷️',
    label: tag.label,
    color: tag.color ?? '#8D99AE',
    detail: photos ? plural(photos, 'photo') : 'Aucune photo',
  }
}
