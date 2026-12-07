import type { TagDto } from '../../../shared/api'
import { CATEGORIES } from '../../../shared/catalog'
import { CUSTOM_LABEL, type WheelConfig } from '../../../shared/wheelConfig'
import { rankQuickTags } from '../../lib/quickTags'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { wheelTrail } from '../../lib/wheel'
import { allFolders, canAddFolder, newFolderId, placementOf } from '../../lib/wheelEdit'
import type { Chip } from './AddPanel'
import { plural } from './nodeLook'

/** Les catégories perso, les plus utilisées d'abord. */
export function rankedTags(quickTags: TagDto[], recent: string[]): TagDto[] {
  return [...rankQuickTags(quickTags, [], recent)].sort((a, b) => b.photoCount - a.photoCount)
}

/** Tout ce que le panneau d'ajout propose, pour le dossier ouvert (`path`). */
export function addChips({
  config,
  path,
  subjects,
  counts,
  tags: ranked,
}: {
  config: WheelConfig
  path: string[]
  subjects: SubjectOption[]
  counts: Record<string, number>
  tags: TagDto[]
}) {
  const statusOf = (
    key: string,
    subject?: { id: string; photos: number },
  ): Pick<Chip, 'here' | 'elsewhere' | 'status'> => {
    const placed = placementOf(config, key)
    if (placed) {
      const isHere = placed.join('/') === path.join('/')
      if (isHere) return { here: true, status: 'Déjà ici' }
      const folder = wheelTrail(config, placed).at(-1)
      return { here: false, elsewhere: true, status: folder ? `Dans « ${folder} »` : 'Sur la roue de départ' }
    }
    if (subject && config.hidden.includes(subject.id)) return { here: false, status: 'Retiré de la roue' }
    return { here: false, status: subject && subject.photos > 0 ? plural(subject.photos, 'photo') : '' }
  }
  const tagChips: Chip[] = ranked.map((tag) => ({
    key: `tag:${tag.id}`,
    look: { emoji: tag.emoji ?? '🏷️', label: tag.label, color: tag.color ?? '#8D99AE' },
    make: () => ({ type: 'tag', id: tag.id }),
    ...statusOf(`tag:${tag.id}`, { id: tag.id, photos: tag.photoCount }),
  }))
  const subjectGroups = CATEGORIES.map((category) => ({
    category,
    chips: subjects
      .filter((subject) => subject.category === category.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(
        (subject): Chip => ({
          key: `subject:${subject.id}`,
          look: { emoji: subject.emoji ?? '🏷️', label: subject.label, color: subject.color ?? '#8D99AE' },
          make: () => ({ type: 'subject', id: subject.id }),
          ...statusOf(`subject:${subject.id}`, { id: subject.id, photos: counts[subject.id] ?? 0 }),
        }),
      ),
  })).filter((group) => group.chips.length > 0)
  const folders = allFolders(config)
  const moreChips: Chip[] = [
    ...CATEGORIES.filter(
      (category) => canAddFolder(path) && !folders.some(({ folder }) => folder.category === category.id),
    ).map(
      (category): Chip => ({
        key: `category:${category.id}`,
        look: { emoji: category.emoji, label: category.label, color: category.color },
        make: () => ({
          type: 'folder',
          id: newFolderId(config),
          label: category.label,
          emoji: category.emoji,
          color: category.color,
          category: category.id,
          children: [],
        }),
        here: false,
        status: 'Le dossier de la catégorie',
      }),
    ),
    {
      key: 'tags',
      look: { emoji: '🏷️', label: CUSTOM_LABEL, color: '#9D7BD8' },
      make: () => ({ type: 'tags' }),
      ...statusOf('tags'),
    },
    {
      key: 'search',
      look: { emoji: '⌨️', label: 'Chercher', color: '#8D99AE' },
      make: () => ({ type: 'search' }),
      ...statusOf('search'),
    },
  ]
  return { tags: tagChips, groups: subjectGroups, others: moreChips }
}
