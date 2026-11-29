import type { TagDto } from '../../shared/api'

/**
 * L'ordre des tags rapides : d'abord ceux déjà posés sur la photo, puis les plus récents,
 * puis les plus utilisés, puis par ordre alphabétique.
 */
export function rankQuickTags(tags: TagDto[], applied: string[], recent: string[]): TagDto[] {
  const position = (list: string[], id: string) => {
    const index = list.indexOf(id)
    return index === -1 ? Number.POSITIVE_INFINITY : index
  }
  return [...tags].sort(
    (a, b) =>
      position(applied, a.id) - position(applied, b.id) ||
      position(recent, a.id) - position(recent, b.id) ||
      b.photoCount - a.photoCount ||
      a.label.localeCompare(b.label, 'fr'),
  )
}
