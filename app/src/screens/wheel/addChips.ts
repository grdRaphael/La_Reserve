import type { TagDto } from '../../../shared/api'
import { CATEGORIES } from '../../../shared/catalog'
import { CUSTOM_LABEL, type WheelConfig, type WheelNode } from '../../../shared/wheelConfig'
import { rankQuickTags } from '../../lib/quickTags'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { collectedSubjects, wheelTrail } from '../../lib/wheel'
import {
  addNode,
  allFolders,
  canRestoreTo,
  childrenAt,
  hideSubject,
  nodeKey,
  placementOf,
  removeAt,
  restoreFolder,
  shelvedFolders,
} from '../../lib/wheelEdit'
import type { Chip } from './AddSheet'
import { folderDetail, plural } from './nodeLook'

/** Les tags perso, les plus utilisés d'abord. */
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
  const autoHome = new Map<string, string[]>()
  const folderPaths = new Map(allFolders(config).map(({ path: to, folder }) => [folder.id, to]))
  for (const [id, list] of collectedSubjects({ config, subjects, quickTags: ranked })) {
    const to = folderPaths.get(id)
    if (to) for (const subject of list) autoHome.set(subject.id, to)
  }

  /** Où en est cette bulle : ici (« − »), ailleurs ou nulle part (« + »). */
  const chip = (node: WheelNode, look: Chip['look'], photos = 0): Chip => {
    const key = nodeKey(node)
    const inFolder = (childrenAt(config, path) ?? []).some((item) => nodeKey(item) === key)
    // Un tag peut aussi être arrivé tout seul dans le dossier de son thème.
    const auto = node.type === 'subject' ? (autoHome.get(node.id) ?? null) : null
    const placed = placementOf(config, key) ?? auto
    const here = inFolder || auto?.join('/') === path.join('/')
    const folder = placed && wheelTrail(config, placed).at(-1)
    const single = node.type === 'tags' || node.type === 'search'
    return {
      key,
      look,
      here,
      placed: placed !== null,
      photos,
      moves: single && placed !== null && !here,
      status: here
        ? 'Déjà ici'
        : placed
          ? folder
            ? `Dans « ${folder} »`
            : 'Sur la première roue'
          : photos > 0
            ? plural(photos, 'photo')
            : '',
      // Arrivé tout seul ailleurs : il y garde sa place, en plus de celle-ci.
      add: () => addNode(auto ? addNode(config, auto, node) : config, path, node),
      remove: () => {
        if (!inFolder && node.type === 'subject') return hideSubject(config, node.id)
        const index = (childrenAt(config, path) ?? []).findIndex((item) => nodeKey(item) === key)
        return index < 0 ? config : removeAt(config, path, index)
      },
    }
  }
  const tags = ranked.map((tag) =>
    chip(
      { type: 'tag', id: tag.id },
      { emoji: tag.emoji ?? '🏷️', label: tag.label, color: tag.color ?? '#8D99AE' },
      tag.photoCount,
    ),
  )
  const groups = CATEGORIES.map((category) => ({
    category,
    chips: subjects
      .filter((subject) => subject.category === category.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((subject) =>
        chip(
          { type: 'subject', id: subject.id },
          { emoji: subject.emoji ?? '🏷️', label: subject.label, color: subject.color ?? '#8D99AE' },
          counts[subject.id],
        ),
      ),
  })).filter((group) => group.chips.length > 0)
  const folders = shelvedFolders(config)
    .filter((folder) => canRestoreTo(folder, path))
    .map(
      (folder): Chip => ({
        key: nodeKey(folder),
        look: { emoji: folder.emoji, label: folder.label, color: folder.color, folder: true },
        here: false,
        placed: false,
        photos: 0,
        moves: false,
        status: folderDetail(folder),
        add: () => restoreFolder(config, path, folder.id),
        remove: () => config,
      }),
    )
  const others = [
    chip({ type: 'tags' }, { emoji: '🏷️', label: CUSTOM_LABEL, color: '#9D7BD8', folder: true }),
    chip({ type: 'search' }, { emoji: '⌨️', label: 'Chercher', color: '#8D99AE' }),
  ]
  return { tags, groups, folders, others }
}

/**
 * Le tiroir (retour du 07/12) : tout ce qu'on peut glisser sur la roue ouverte. D'abord ce qui
 * n'est nulle part, puis les tags les plus utilisés.
 */
export function drawerChips({ tags, groups, folders, others }: ReturnType<typeof addChips>): Chip[] {
  return [...folders, ...tags, ...groups.flatMap((group) => group.chips), ...others]
    .filter((chip) => !chip.here)
    .sort((a, b) => Number(a.placed) - Number(b.placed) || b.photos - a.photos)
}
