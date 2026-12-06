import type { TagDto } from '../../../shared/api'
import { CATEGORIES } from '../../../shared/catalog'
import { CUSTOM_LABEL, type WheelNode } from '../../../shared/wheelConfig'
import type { SubjectOption } from '../../lib/subjectSuggestions'

/** Ce qu'on montre d'une case de la roue dans « Ma roue ». */
export type NodeLook = {
  emoji: string
  label: string
  detail: string
  color: string
  /** Sujet ou étiquette qui n'existe plus (supprimé, masqué) : la case ne s'affiche pas au tri. */
  missing?: boolean
}

export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

export function nodeLook(
  node: WheelNode,
  data: { subjects: SubjectOption[]; quickTags: TagDto[]; counts: Record<string, number> },
): NodeLook {
  if (node.type === 'folder') {
    const category = CATEGORIES.find((item) => item.id === node.category)
    const parts = [
      category ? `Catégorie ${category.label}` : 'Dossier',
      plural(node.children.length, 'case'),
      node.collects ? 'reçoit les nouveaux sujets' : '',
    ]
    return {
      emoji: node.emoji,
      label: node.label,
      color: node.color,
      detail: parts.filter(Boolean).join(' · '),
    }
  }
  if (node.type === 'subject') {
    const subject = data.subjects.find((item) => item.id === node.id)
    if (!subject)
      return {
        emoji: '❔',
        label: node.id,
        color: '#5A5470',
        detail: 'Sujet masqué ou supprimé',
        missing: true,
      }
    return {
      emoji: subject.emoji ?? '🏷️',
      label: subject.label,
      color: subject.color ?? '#8D99AE',
      detail: `Sujet · ${plural(data.counts[subject.id] ?? 0, 'photo')}`,
    }
  }
  if (node.type === 'tag') {
    const tag = data.quickTags.find((item) => item.id === node.id)
    if (!tag)
      return {
        emoji: '❔',
        label: node.id,
        color: '#5A5470',
        detail: 'Catégorie perso supprimée',
        missing: true,
      }
    return {
      emoji: tag.emoji ?? '🏷️',
      label: tag.label,
      color: tag.color ?? '#8D99AE',
      detail: `Catégorie perso · ${plural(tag.photoCount, 'photo')}`,
    }
  }
  if (node.type === 'tags') {
    return {
      emoji: '🏷️',
      label: CUSTOM_LABEL,
      color: '#9D7BD8',
      detail: 'Toutes tes catégories perso, les plus utilisées d’abord',
    }
  }
  return { emoji: '⌨️', label: 'Chercher', color: '#8D99AE', detail: 'Trouver un sujet au clavier' }
}
