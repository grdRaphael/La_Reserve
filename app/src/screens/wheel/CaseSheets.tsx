import type { WheelConfig } from '../../../shared/wheelConfig'
import { wheelTrail } from '../../lib/wheel'
import { allFolders, canMoveTo, childrenAt, moveTo, removeAt } from '../../lib/wheelEdit'
import { Emoji } from '../../ui/Emoji'
import { BottomSheet } from './BottomSheet'
import type { BubbleTask } from './BubbleEditor'
import { nodeLook, removedText } from './nodeLook'
import type { Save, TagStore } from './useWheelSaver'

/** La feuille ouverte : les options d'une bulle (`index` dans le dossier), ou où la ranger. */
export type Sheet = { kind: 'case' | 'move'; index: number }

/** Les options d'une bulle qu'on touche pendant qu'on modifie la roue. */
export function CaseSheets({
  sheet,
  setSheet,
  config,
  path,
  setPath,
  data,
  save,
  onEdit,
}: {
  sheet: Sheet | null
  setSheet: (sheet: Sheet | null) => void
  config: WheelConfig
  path: string[]
  setPath: (path: string[]) => void
  data: Pick<TagStore, 'subjects' | 'quickTags' | 'counts'>
  save: Save
  onEdit: (task: BubbleTask) => void
}) {
  const node = sheet ? childrenAt(config, path)?.[sheet.index] : undefined
  if (!sheet || !node) return null
  const look = nodeLook(node, data)

  if (sheet.kind === 'move') {
    const targets = [
      { path: [] as string[], label: 'Première roue', emoji: '🎡' },
      ...allFolders(config).map(({ path: to, folder }) => ({
        path: to,
        label: folder.label,
        emoji: folder.emoji,
      })),
    ]
    return (
      <BottomSheet title={`Ranger « ${look.label} » dans…`} onClose={() => setSheet(null)}>
        <div className="wheel-other">
          {targets.map((target) => (
            <button
              key={target.path.join('/') || 'root'}
              type="button"
              className="sort-link wheel-move-target"
              style={{ paddingLeft: 12 + target.path.length * 16 }}
              disabled={!canMoveTo(config, path, sheet.index, target.path)}
              onClick={() => {
                save(moveTo(config, path, sheet.index, target.path), `Rangé dans « ${target.label} »`, true)
                setSheet(null)
              }}
            >
              <Emoji char={target.emoji} /> {target.label}
            </button>
          ))}
        </div>
      </BottomSheet>
    )
  }

  const editable =
    node.type === 'folder'
      ? ({ kind: 'folder', path, id: node.id } as const)
      : node.type === 'tag' && data.quickTags.some((tag) => tag.id === node.id)
        ? ({ kind: 'tag', path, id: node.id } as const)
        : null
  return (
    <BottomSheet title={look.label} onClose={() => setSheet(null)}>
      <p className="wheel-hint">{look.detail}</p>
      <div className="wheel-other">
        {node.type === 'folder' && (
          <button
            type="button"
            className="sort-link"
            onClick={() => {
              setSheet(null)
              setPath([...path, node.id])
            }}
          >
            <Emoji char="📂" /> Ouvrir
          </button>
        )}
        {editable && (
          <button
            type="button"
            className="sort-link"
            onClick={() => {
              setSheet(null)
              onEdit(editable)
            }}
          >
            <Emoji char="✏️" /> Nom et icône
          </button>
        )}
        {path.length > 0 && (
          <button
            type="button"
            className="sort-link"
            disabled={!canMoveTo(config, path, sheet.index, [])}
            onClick={() => {
              save(moveTo(config, path, sheet.index, []), 'Mis sur la première roue', true)
              setSheet(null)
            }}
          >
            <Emoji char="⭐" /> Mettre sur la première roue
          </button>
        )}
        <button
          type="button"
          className="sort-link"
          onClick={() => setSheet({ kind: 'move', index: sheet.index })}
        >
          <Emoji char="📁" /> Ranger dans un dossier
        </button>
        <button
          type="button"
          className="sort-link danger"
          onClick={() => {
            save(
              removeAt(config, path, sheet.index),
              removedText(look.label, wheelTrail(config, path).at(-1)),
              true,
            )
            setSheet(null)
          }}
        >
          <Emoji char="🗑" /> {path.length > 0 ? 'Retirer de ce dossier' : 'Retirer de la roue'}
        </button>
      </div>
    </BottomSheet>
  )
}
