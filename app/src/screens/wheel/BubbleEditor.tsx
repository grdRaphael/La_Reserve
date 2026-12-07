import type { WheelConfig, WheelFolder } from '../../../shared/wheelConfig'
import { createTag, updateTag } from '../../lib/api'
import { addNode, childrenAt, newFolderId, updateFolder } from '../../lib/wheelEdit'
import { type BubbleFields, BubbleSheet } from './BubbleSheet'
import type { Save, TagStore } from './useWheelSaver'

/**
 * Le dossier ou le tag qu'on crée (sans `id`) ou qu'on modifie. `path` : le dossier où il est ;
 * pour un nouveau tag, `null` le laisse seulement dans « Mes tags ».
 */
export type BubbleTask =
  | { kind: 'folder'; path: string[]; id?: string }
  | { kind: 'tag'; path: string[] | null; id?: string }

const NEW_FOLDER: BubbleFields = { label: '', emoji: '📁', color: '#E9A23B' }
const NEW_TAG: BubbleFields = { label: '', emoji: '🏷️', color: '#9D7BD8' }

/** « Nouveau tag », puis « Nouveau tag 2 »… : deux tags ne peuvent pas avoir le même nom. */
export function freeName(name: string, used: readonly string[]): string {
  const taken = new Set(used.map((label) => label.toLowerCase()))
  for (let count = 1; ; count += 1) {
    const label = count === 1 ? name : `${name} ${count}`
    if (!taken.has(label.toLowerCase())) return label
  }
}

function folderOf(config: WheelConfig, { path, id }: { path: string[]; id?: string }) {
  const nodes = childrenAt(config, path) ?? []
  const index = nodes.findIndex((node) => node.type === 'folder' && node.id === id)
  return { index, folder: nodes[index] as WheelFolder | undefined }
}

/** La fiche « icône et nom », qui crée ou modifie pour de bon. */
export function BubbleEditor({
  task,
  config,
  store,
  save,
  onPreview,
  onClose,
}: {
  task: BubbleTask
  config: WheelConfig
  store: Pick<TagStore, 'subjects' | 'quickTags' | 'addQuickTag' | 'refresh'>
  save: Save
  onPreview?: (fields: BubbleFields) => void
  onClose: () => void
}) {
  if (task.kind === 'folder') {
    const { index, folder } = folderOf(config, task)
    return (
      <BubbleSheet
        title={folder ? 'Modifier le dossier' : 'Nouveau dossier'}
        initial={folder ?? NEW_FOLDER}
        placeholder={folder?.label ?? 'Nouveau dossier'}
        maxLength={30}
        folder
        onPreview={onPreview}
        onCancel={onClose}
        onDone={({ label, emoji, color }) => {
          const look = { label, emoji, color }
          if (folder) save(updateFolder(config, task.path, index, look))
          else
            save(
              addNode(config, task.path, { type: 'folder', id: newFolderId(config), ...look, children: [] }),
            )
          onClose()
        }}
      />
    )
  }

  const quick = store.quickTags.find((item) => item.id === task.id)
  const tag = quick ?? store.subjects.find((item) => item.id === task.id)
  return (
    <BubbleSheet
      title={tag ? 'Modifier le tag' : 'Nouveau tag'}
      initial={
        tag
          ? { label: tag.label, emoji: tag.emoji ?? NEW_TAG.emoji, color: tag.color ?? NEW_TAG.color }
          : NEW_TAG
      }
      placeholder={
        tag?.label ??
        freeName(
          'Nouveau tag',
          store.quickTags.map(({ label }) => label),
        )
      }
      maxLength={40}
      onPreview={onPreview}
      onCancel={onClose}
      onDone={async ({ label, emoji, color }) => {
        try {
          if (tag) {
            const { tag: saved } = await updateTag(tag.id, { label, emoji, color })
            if (quick) store.addQuickTag({ ...quick, ...saved })
            else store.refresh()
          } else {
            const { tag: created } = await createTag({ label, kind: 'free', emoji, color })
            store.addQuickTag(created)
            if (task.path) save(addNode(config, task.path, { type: 'tag', id: created.id }))
          }
          onClose()
        } catch {
          window.alert('Impossible d’enregistrer ce tag (nom déjà pris, ou pas de connexion).')
        }
      }}
    />
  )
}
