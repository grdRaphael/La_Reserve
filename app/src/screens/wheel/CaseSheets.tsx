import type { TagDto } from '../../../shared/api'
import type { WheelConfig } from '../../../shared/wheelConfig'
import { createTag, updateTag } from '../../lib/api'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import {
  addNode,
  allFolders,
  canMoveTo,
  childrenAt,
  moveTo,
  newFolderId,
  removeAt,
  updateFolder,
} from '../../lib/wheelEdit'
import { Emoji } from '../../ui/Emoji'
import { BottomSheet } from './BottomSheet'
import { CustomCaseForm, type CustomKind, DEFAULT_CUSTOM_EMOJI } from './CustomCaseForm'
import { FolderForm } from './FolderForm'
import { nodeLook } from './nodeLook'

/** La feuille ouverte : les options d'une case (`index` dans le dossier), ou une création. */
export type Sheet =
  | { kind: 'case'; index: number }
  | { kind: 'edit'; index: number }
  | { kind: 'move'; index: number }
  | { kind: 'new-folder' }
  | { kind: 'new-tag' }
  | { kind: 'edit-tag'; id: string }

/**
 * Les feuilles qui modifient une case ou en créent une, communes à « Ma roue » et à la
 * modification sur place pendant le tri.
 */
export function CaseSheets({
  sheet,
  setSheet,
  config,
  path,
  setPath,
  data,
  save,
  addQuickTag,
  onNotice,
}: {
  sheet: Sheet | null
  setSheet: (sheet: Sheet | null) => void
  config: WheelConfig
  path: string[]
  setPath: (path: string[]) => void
  data: { subjects: SubjectOption[]; quickTags: TagDto[]; counts: Record<string, number> }
  save: (next: WheelConfig, text?: string, undoable?: boolean) => void
  addQuickTag: (tag: TagDto) => void
  onNotice: (text: string) => void
}) {
  const { quickTags } = data
  const folders = allFolders(config)
  const sheetNode = sheet && 'index' in sheet ? childrenAt(config, path)?.[sheet.index] : undefined
  return (
    <>
      {sheet?.kind === 'case' && sheetNode && (
        <BottomSheet title={nodeLook(sheetNode, data).label} onClose={() => setSheet(null)}>
          <p className="wheel-hint">{nodeLook(sheetNode, data).detail}</p>
          <div className="wheel-other">
            {sheetNode.type === 'folder' && (
              <>
                <button
                  type="button"
                  className="sort-link"
                  onClick={() => {
                    setSheet(null)
                    setPath([...path, sheetNode.id])
                  }}
                >
                  <Emoji char="📂" /> Ouvrir
                </button>
                <button
                  type="button"
                  className="sort-link"
                  onClick={() => setSheet({ kind: 'edit', index: sheet.index })}
                >
                  <Emoji char="✏️" /> Nom, emoji, couleur, catégorie
                </button>
              </>
            )}
            {sheetNode.type === 'tag' && quickTags.some((tag) => tag.id === sheetNode.id) && (
              <button
                type="button"
                className="sort-link"
                onClick={() => setSheet({ kind: 'edit-tag', id: sheetNode.id })}
              >
                <Emoji char="✏️" /> Nom, icône, couleur
              </button>
            )}
            {path.length > 0 && (
              <button
                type="button"
                className="sort-link"
                disabled={!canMoveTo(config, path, sheet.index, [])}
                onClick={() => {
                  save(moveTo(config, path, sheet.index, []), 'Mis dans la roue de départ', true)
                  setSheet(null)
                }}
              >
                <Emoji char="⭐" /> Mettre dans la roue de départ
              </button>
            )}
            <button
              type="button"
              className="sort-link"
              onClick={() => setSheet({ kind: 'move', index: sheet.index })}
            >
              ↗︎ Déplacer dans un dossier
            </button>
            <button
              type="button"
              className="sort-link danger"
              onClick={() => {
                const label = nodeLook(sheetNode, data).label
                save(removeAt(config, path, sheet.index), `« ${label} » retiré de la roue`, true)
                setSheet(null)
              }}
            >
              <Emoji char="🗑" /> Retirer de la roue
            </button>
          </div>
        </BottomSheet>
      )}

      {sheet?.kind === 'edit' && sheetNode?.type === 'folder' && (
        <BottomSheet title="Modifier le dossier" onClose={() => setSheet(null)}>
          <FolderForm
            initial={sheetNode}
            submitLabel="Enregistrer"
            onCancel={() => setSheet(null)}
            onSubmit={(fields) => {
              save(updateFolder(config, path, sheet.index, fields))
              setSheet(null)
            }}
          />
        </BottomSheet>
      )}

      {sheet?.kind === 'move' && sheetNode && (
        <BottomSheet title={`Déplacer « ${nodeLook(sheetNode, data).label} »`} onClose={() => setSheet(null)}>
          <div className="wheel-other">
            {[
              { path: [] as string[], label: 'Roue de départ', emoji: '🎡' },
              ...folders.map(({ path: to, folder }) => ({
                path: to,
                label: folder.label,
                emoji: folder.emoji,
              })),
            ].map((target) => (
              <button
                key={target.path.join('/') || 'root'}
                type="button"
                className="sort-link wheel-move-target"
                style={{ paddingLeft: 12 + target.path.length * 16 }}
                disabled={!canMoveTo(config, path, sheet.index, target.path)}
                onClick={() => {
                  save(
                    moveTo(config, path, sheet.index, target.path),
                    `Déplacé dans « ${target.label} »`,
                    true,
                  )
                  setSheet(null)
                }}
              >
                <Emoji char={target.emoji} /> {target.label}
              </button>
            ))}
          </div>
        </BottomSheet>
      )}

      {sheet?.kind === 'new-folder' && (
        <BottomSheet title="Nouveau dossier" onClose={() => setSheet(null)}>
          <FolderForm
            initial={{ label: '', emoji: '📁', color: '#9D7BD8' }}
            submitLabel="Créer"
            onCancel={() => setSheet(null)}
            onSubmit={(fields) => {
              const id = newFolderId(config)
              save(
                addNode(config, path, { type: 'folder', id, ...fields, children: [] }),
                `Dossier « ${fields.label} » créé`,
              )
              setSheet(null)
            }}
          />
        </BottomSheet>
      )}

      {sheet?.kind === 'new-tag' && (
        <BottomSheet title="Nouvelle catégorie perso" onClose={() => setSheet(null)}>
          <CustomCaseForm
            submitLabel="Créer et ajouter"
            onCancel={() => setSheet(null)}
            onSubmit={async ({ label, kind, emoji, color }) => {
              try {
                const { tag } = await createTag({ label, kind, emoji, color })
                addQuickTag(tag)
                save(addNode(config, path, { type: 'tag', id: tag.id }), `« ${tag.label} » créée et ajoutée`)
                setSheet(null)
              } catch {
                window.alert('Impossible de créer cette catégorie pour le moment. Vérifie la connexion.')
              }
            }}
          />
        </BottomSheet>
      )}

      {sheet?.kind === 'edit-tag' &&
        (() => {
          const tag = quickTags.find((item) => item.id === sheet.id)
          if (!tag) return null
          return (
            <BottomSheet title={`Modifier « ${tag.label} »`} onClose={() => setSheet(null)}>
              <CustomCaseForm
                initial={{
                  label: tag.label,
                  emoji: tag.emoji ?? DEFAULT_CUSTOM_EMOJI,
                  color: tag.color ?? '#9D7BD8',
                  kind: tag.kind as CustomKind,
                }}
                submitLabel="Enregistrer"
                onCancel={() => setSheet(null)}
                onSubmit={async (fields) => {
                  try {
                    const { tag: saved } = await updateTag(tag.id, fields)
                    addQuickTag({ ...tag, ...saved })
                    onNotice(`« ${saved.label} » modifiée`)
                    setSheet(null)
                  } catch {
                    window.alert('Impossible d’enregistrer (nom déjà pris, ou pas de connexion).')
                  }
                }}
              />
            </BottomSheet>
          )
        })()}
    </>
  )
}
