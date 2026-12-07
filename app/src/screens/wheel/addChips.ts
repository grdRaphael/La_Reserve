import type { TagDto } from '../../../shared/api'
import { CATEGORIES } from '../../../shared/catalog'
import { CUSTOM_LABEL, type WheelConfig, type WheelNode } from '../../../shared/wheelConfig'
import { rankQuickTags } from '../../lib/quickTags'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { wheelTrail } from '../../lib/wheel'
import {
  addNode,
  canRestoreTo,
  childrenAt,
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
  /** Où en est cette bulle : ici (« − »), ailleurs ou nulle part (« + »). */
  const chip = (node: WheelNode, look: Chip['look'], photos = 0): Chip => {
    const key = nodeKey(node)
    const placed = placementOf(config, key)
    const here = placed?.join('/') === path.join('/')
    const folder = placed && wheelTrail(config, placed).at(-1)
    return {
      key,
      look,
      here,
      elsewhere: placed !== null && !here,
      status: here
        ? 'Déjà ici'
        : placed
          ? folder
            ? `Dans « ${folder} »`
            : 'Sur la première roue'
          : photos > 0
            ? plural(photos, 'photo')
            : '',
      add: () => addNode(config, path, node),
      remove: () => {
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
        look: folder,
        here: false,
        elsewhere: false,
        status: folderDetail(folder),
        add: () => restoreFolder(config, path, folder.id),
        remove: () => config,
      }),
    )
  const others = [
    chip({ type: 'tags' }, { emoji: '🏷️', label: CUSTOM_LABEL, color: '#9D7BD8' }),
    chip({ type: 'search' }, { emoji: '⌨️', label: 'Chercher', color: '#8D99AE' }),
  ]
  return { tags, groups, folders, others }
}
