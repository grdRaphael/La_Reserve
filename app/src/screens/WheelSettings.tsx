import { PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom'
import { DragDropProvider } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import { type ReactNode, useMemo, useState } from 'react'
import { CATEGORIES } from '../../shared/catalog'
import { TAGS_PATH, type WheelConfig, type WheelNode } from '../../shared/wheelConfig'
import { createTag } from '../lib/api'
import { rankQuickTags } from '../lib/quickTags'
import { normalize } from '../lib/subjectSuggestions'
import { useSubjects } from '../lib/useSubjects'
import { resetWheelConfig, saveWheelConfig, useWheelConfig } from '../lib/useWheelConfig'
import { collectedSubjects, WHEEL_MAX, type WheelSource, wheelTrail } from '../lib/wheel'
import {
  addNode,
  allFolders,
  canAddFolder,
  canMoveTo,
  childrenAt,
  moveTo,
  newFolderId,
  nodeKey,
  placementOf,
  removeAt,
  reorder,
  updateFolder,
} from '../lib/wheelEdit'
import { CreateTagSheet } from './sort/CreateTagSheet'
import { FolderForm } from './wheel/FolderForm'
import { NodeRow, type RowLook } from './wheel/NodeRow'
import { WheelPreview } from './wheel/WheelPreview'

type Sheet =
  | { kind: 'add' }
  | { kind: 'actions'; index: number }
  | { kind: 'move'; index: number }
  | { kind: 'edit'; index: number }
  | { kind: 'new-folder' }
  | { kind: 'new-tag' }

type AddTab = 'subjects' | 'tags' | 'other'

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

/**
 * « Ma roue » (ticket n°30, demande du 05/12) : régler la roue du tri dans les moindres
 * détails. Les dossiers et les cases, leur ordre (donc leur place sur l'éventail), ce que
 * chaque dossier contient, et les étiquettes perso les plus utilisées à mettre dans la roue
 * en un geste. Tout est enregistré aussitôt, sur le téléphone puis en ligne.
 */
export function WheelSettings({ onClose }: { onClose: () => void }) {
  const { config, custom, pending } = useWheelConfig()
  const { subjects, counts, quickTags, recentQuick, addQuickTag } = useSubjects()
  const [path, setPath] = useState<string[]>([])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [tab, setTab] = useState<AddTab>('subjects')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const ranked = useMemo(() => rankQuickTags(quickTags, [], recentQuick), [quickTags, recentQuick])
  const source: WheelSource = { config, subjects, quickTags: ranked }
  const nodes = childrenAt(config, path)
  // Dossier disparu (réinitialisé, déplacé) : retour à la roue de départ.
  if (nodes === null && path.length > 0) setPath([])
  const here = nodes ?? []
  const auto = collectedSubjects(source).get(path.at(-1) ?? '') ?? []
  const trail = wheelTrail(config, path)
  const save = (next: WheelConfig, message?: string) => {
    saveWheelConfig(next)
    setNotice(message ?? null)
  }

  const subjectOf = (id: string) => subjects.find((subject) => subject.id === id)
  const tagOf = (id: string) => quickTags.find((tag) => tag.id === id)

  const lookOf = (node: WheelNode): RowLook => {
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
      const subject = subjectOf(node.id)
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
        detail: `Sujet · ${plural(counts[subject.id] ?? 0, 'photo')}`,
      }
    }
    if (node.type === 'tag') {
      const tag = tagOf(node.id)
      if (!tag)
        return { emoji: '❔', label: node.id, color: '#5A5470', detail: 'Étiquette supprimée', missing: true }
      return {
        emoji: tag.emoji ?? '🏷️',
        label: tag.label,
        color: tag.color ?? '#8D99AE',
        detail: `Étiquette perso · ${plural(tag.photoCount, 'photo')}`,
      }
    }
    if (node.type === 'tags') {
      return {
        emoji: '🏷️',
        label: 'Étiquettes',
        color: '#9D7BD8',
        detail: 'Toutes tes étiquettes perso, les plus utilisées d’abord',
      }
    }
    return { emoji: '⌨️', label: 'Chercher', color: '#8D99AE', detail: 'Trouver un sujet au clavier' }
  }

  /** Où est déjà ce sujet ou cette étiquette ? (« ici », « dans Big Five », « retiré »…) */
  const whereIs = (key: string, subjectId?: string): { here: boolean; text: string } => {
    const placed = placementOf(config, key)
    if (placed) {
      const isHere = placed.join('/') === path.join('/')
      return {
        here: isHere,
        text: isHere ? 'ici ✓' : `dans ${wheelTrail(config, placed).at(-1) ?? 'la roue'}`,
      }
    }
    if (subjectId) {
      if (config.hidden.includes(subjectId)) return { here: false, text: 'retiré' }
      for (const [folder, list] of collectedSubjects(source)) {
        if (list.some((subject) => subject.id === subjectId)) {
          const found = allFolders(config).find((item) => item.folder.id === folder)
          return { here: false, text: `auto · ${found?.folder.label ?? ''}` }
        }
      }
    }
    return { here: false, text: 'pas dans la roue' }
  }

  const add = (node: WheelNode, label: string) => save(addNode(config, path, node), `« ${label} » ajouté ici`)

  const suggestions = ranked.filter((tag) => placementOf(config, `tag:${tag.id}`) === null).slice(0, 4)
  const total = here.length + auto.length
  const sheetNode = sheet && 'index' in sheet ? here[sheet.index] : undefined

  const goUp = () => {
    setNotice(null)
    if (path.length > 0) setPath(path.slice(0, -1))
    else onClose()
  }

  return (
    <main className="tags-screen wheel-settings">
      <header className="tags-top">
        <button
          type="button"
          className="sort-back"
          onClick={goUp}
          aria-label={path.length > 0 ? 'Remonter' : 'Retour à l’accueil'}
        >
          ‹
        </button>
        <h1>{path.length > 0 ? trail.join(' › ') : 'Ma roue'}</h1>
        <span className="wheel-saved" aria-live="polite">
          {pending ? 'Envoi…' : 'Enregistré'}
        </span>
      </header>

      <WheelPreview
        source={source}
        path={path}
        onBack={goUp}
        onOpen={(item) => {
          if (item.kind === 'tags')
            setNotice('« Étiquettes » montre toutes tes étiquettes perso, les plus utilisées d’abord.')
          else if ('id' in item) setPath([...path, item.id])
        }}
      />

      <p className="wheel-hint">
        L’ordre de la liste est celui de l’éventail : la case 1 s’ouvre en bas, près du pouce
        {path.length > 0 ? ' (juste après Retour)' : ''}, la dernière tout en haut. Glisse ⠿ pour changer de
        place.
      </p>
      {notice && <p className="wheel-notice">{notice}</p>}

      <DragDropProvider
        sensors={(defaults) => [
          ...defaults.filter((sensor) => sensor !== PointerSensor),
          PointerSensor.configure({
            // Seule la poignée fait glisser : au doigt, ça part tout de suite ; à la souris, après 4 px.
            activationConstraints(event) {
              if (event.pointerType === 'touch') return undefined
              return [new PointerActivationConstraints.Distance({ value: 4 })]
            },
          }),
        ]}
        onDragEnd={(event) => {
          if (event.canceled) return
          const { source: dragged } = event.operation
          if (isSortable(dragged) && dragged.initialIndex !== dragged.index) {
            save(reorder(config, path, dragged.initialIndex, dragged.index))
          }
        }}
      >
        <ul className="wheel-list">
          {here.map((node, index) => (
            <NodeRow
              key={`${path.join('/')}|${nodeKey(node)}`}
              id={`${path.join('/')}|${nodeKey(node)}`}
              index={index}
              node={node}
              look={lookOf(node)}
              onOpen={node.type === 'folder' ? () => setPath([...path, node.id]) : null}
              onActions={() => setSheet({ kind: 'actions', index })}
            />
          ))}
        </ul>
      </DragDropProvider>

      {auto.length > 0 && (
        <section className="wheel-auto">
          <h2>Arrivés tout seuls</h2>
          <p className="wheel-hint">
            Nouveaux sujets de la catégorie, rangés ici à la suite. Fixe-les pour choisir leur place.
          </p>
          <ul className="wheel-list">
            {auto.map((subject) => (
              <li key={subject.id} className="wheel-row auto">
                <span className="tag-dot" aria-hidden="true">
                  {subject.emoji ?? '🏷️'}
                </span>
                <span className="wheel-row-name">
                  {subject.label}
                  <small>Sujet · {plural(counts[subject.id] ?? 0, 'photo')}</small>
                </span>
                <button
                  type="button"
                  className="wheel-chip"
                  onClick={() => add({ type: 'subject', id: subject.id }, subject.label)}
                >
                  Fixer
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {total > WHEEL_MAX && (
        <p className="wheel-hint">
          {total} cases : au-delà de {WHEEL_MAX}, la roue montre {WHEEL_MAX - 1} cases et « Plus… ».
        </p>
      )}
      {here.length === 0 && auto.length === 0 && (
        <p className="wheel-hint">Dossier vide.{lookOfCategory(config, path)}</p>
      )}

      <button type="button" className="primary wheel-add" onClick={() => setSheet({ kind: 'add' })}>
        ＋ Ajouter une case
      </button>

      {suggestions.length > 0 && (
        <section className="wheel-suggest">
          <h2>Tes étiquettes les plus utilisées</h2>
          <p className="wheel-hint">Un toucher pour les mettre ici, sans passer par « Étiquettes ».</p>
          <div className="wheel-chips">
            {suggestions.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="wheel-chip"
                onClick={() => add({ type: 'tag', id: tag.id }, tag.label)}
              >
                ＋ {tag.emoji ? `${tag.emoji} ` : ''}
                {tag.label}
                {tag.photoCount > 0 && <small> · {tag.photoCount}</small>}
              </button>
            ))}
          </div>
        </section>
      )}

      {path.length === 0 && (
        <button
          type="button"
          className="sort-link wheel-reset"
          disabled={!custom}
          onClick={() => {
            if (window.confirm('Revenir à la roue de départ ? Tes réglages seront perdus.')) {
              void resetWheelConfig()
              setNotice('Roue de départ remise.')
            }
          }}
        >
          Revenir à la roue de départ
        </button>
      )}

      {sheet?.kind === 'add' && (
        <BottomSheet title="Ajouter ici" onClose={() => setSheet(null)}>
          <div className="wheel-tabs" role="tablist">
            {(
              [
                ['subjects', 'Sujets'],
                ['tags', 'Étiquettes'],
                ['other', 'Dossiers et +'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                className={tab === value ? 'wheel-tab chosen' : 'wheel-tab'}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'subjects' && (
            <>
              <input
                className="wheel-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Chercher un sujet"
                aria-label="Chercher un sujet"
              />
              {CATEGORIES.map((category) => {
                const list = subjects
                  .filter((subject) => subject.category === category.id)
                  .filter((subject) => normalize(subject.label).includes(normalize(query)))
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                if (list.length === 0) return null
                return (
                  <section key={category.id} className="wheel-pick-group">
                    <h3>
                      {category.emoji} {category.label}
                    </h3>
                    {list.map((subject) => (
                      <PickRow
                        key={subject.id}
                        emoji={subject.emoji ?? '🏷️'}
                        label={subject.label}
                        status={whereIs(`subject:${subject.id}`, subject.id)}
                        onPick={() => add({ type: 'subject', id: subject.id }, subject.label)}
                      />
                    ))}
                  </section>
                )
              })}
            </>
          )}
          {tab === 'tags' && (
            <>
              <button
                type="button"
                className="sort-link wheel-new"
                onClick={() => setSheet({ kind: 'new-tag' })}
              >
                ＋ Créer une étiquette
              </button>
              {[...quickTags]
                .sort((a, b) => b.photoCount - a.photoCount || a.label.localeCompare(b.label, 'fr'))
                .map((tag) => (
                  <PickRow
                    key={tag.id}
                    emoji={tag.emoji ?? '🏷️'}
                    label={`${tag.label} · ${plural(tag.photoCount, 'photo')}`}
                    status={whereIs(`tag:${tag.id}`)}
                    onPick={() => add({ type: 'tag', id: tag.id }, tag.label)}
                  />
                ))}
              {quickTags.length === 0 && <p className="wheel-hint">Aucune étiquette perso pour l’instant.</p>}
            </>
          )}
          {tab === 'other' && (
            <div className="wheel-other">
              <button
                type="button"
                className="sort-link"
                disabled={!canAddFolder(path)}
                onClick={() => setSheet({ kind: 'new-folder' })}
              >
                📁 Nouveau dossier
              </button>
              {!canAddFolder(path) && (
                <p className="wheel-hint">Pas de dossier plus profond ici (4 niveaux au plus).</p>
              )}
              {CATEGORIES.filter(
                (category) => !allFolders(config).some(({ folder }) => folder.category === category.id),
              ).map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="sort-link"
                  disabled={!canAddFolder(path)}
                  onClick={() => {
                    add(
                      {
                        type: 'folder',
                        id: newFolderId(config),
                        label: category.label,
                        emoji: category.emoji,
                        color: category.color,
                        category: category.id,
                        children: [],
                      },
                      category.label,
                    )
                    setSheet(null)
                  }}
                >
                  {category.emoji} Catégorie « {category.label} »
                </button>
              ))}
              {[
                { node: { type: 'tags' } as const, label: '🏷️ Le dossier « Étiquettes »' },
                { node: { type: 'search' } as const, label: '⌨️ « Chercher »' },
              ].map(({ node, label }) => {
                const placed = placementOf(config, nodeKey(node))
                return (
                  <button
                    key={node.type}
                    type="button"
                    className="sort-link"
                    disabled={placed?.join('/') === path.join('/')}
                    onClick={() => {
                      save(addNode(config, path, node), `${label} est ici`)
                      setSheet(null)
                    }}
                  >
                    {label}
                    {placed && placed.join('/') !== path.join('/') && <small> (déplacé ici)</small>}
                  </button>
                )
              })}
            </div>
          )}
        </BottomSheet>
      )}

      {sheet?.kind === 'new-tag' && (
        <CreateTagSheet
          onClose={() => setSheet(null)}
          onCreate={async (label, kind) => {
            const { tag } = await createTag({ label, kind })
            addQuickTag(tag)
            add({ type: 'tag', id: tag.id }, tag.label)
          }}
        />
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

      {sheet?.kind === 'actions' && sheetNode && (
        <BottomSheet title={lookOf(sheetNode).label} onClose={() => setSheet(null)}>
          <div className="wheel-other">
            {sheetNode.type === 'folder' && (
              <>
                <button type="button" className="sort-link" onClick={() => setPath([...path, sheetNode.id])}>
                  📂 Ouvrir
                </button>
                <button
                  type="button"
                  className="sort-link"
                  onClick={() => setSheet({ kind: 'edit', index: sheet.index })}
                >
                  ✏️ Nom, emoji, couleur, catégorie
                </button>
              </>
            )}
            <button
              type="button"
              className="sort-link"
              onClick={() => setSheet({ kind: 'move', index: sheet.index })}
            >
              ↗︎ Déplacer dans un autre dossier
            </button>
            <button
              type="button"
              className="sort-link"
              disabled={sheet.index === 0}
              onClick={() => {
                save(reorder(config, path, sheet.index, 0))
                setSheet(null)
              }}
            >
              ⤓ Première case (près du pouce)
            </button>
            <button
              type="button"
              className="sort-link"
              disabled={sheet.index === here.length - 1}
              onClick={() => {
                save(reorder(config, path, sheet.index, here.length - 1))
                setSheet(null)
              }}
            >
              ⤒ Dernière case (tout en haut)
            </button>
            <button
              type="button"
              className="sort-link danger"
              onClick={() => {
                const inside = sheetNode.type === 'folder' ? sheetNode.children.length : 0
                if (
                  inside > 0 &&
                  !window.confirm(
                    `Retirer « ${lookOf(sheetNode).label} » et ses ${plural(inside, 'case')} de la roue ?`,
                  )
                ) {
                  return
                }
                save(
                  removeAt(config, path, sheet.index),
                  sheetNode.type === 'subject'
                    ? `« ${lookOf(sheetNode).label} » n’est plus dans la roue (toujours dans Chercher).`
                    : `« ${lookOf(sheetNode).label} » retiré de la roue.`,
                )
                setSheet(null)
              }}
            >
              🗑 Retirer de la roue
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
        <BottomSheet title={`Déplacer « ${lookOf(sheetNode).label} »`} onClose={() => setSheet(null)}>
          <div className="wheel-other">
            {[
              { path: [] as string[], label: 'Roue de départ', emoji: '🎡' },
              ...allFolders(config).map(({ path: to, folder }) => ({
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
                  save(moveTo(config, path, sheet.index, target.path), `Déplacé dans « ${target.label} »`)
                  setSheet(null)
                }}
              >
                {target.emoji} {target.label}
              </button>
            ))}
          </div>
        </BottomSheet>
      )}
    </main>
  )
}

/** Petit rappel pour un dossier de catégorie vide : il choisit alors la catégorie. */
function lookOfCategory(config: WheelConfig, path: string[]): string {
  if (path[0] === TAGS_PATH) return ''
  const folders = allFolders(config)
  const folder = folders.find((item) => item.path.join('/') === path.join('/'))?.folder
  return folder?.category ? ' Pendant le tri, il donne directement sa catégorie à la photo.' : ''
}

function PickRow({
  emoji,
  label,
  status,
  onPick,
}: {
  emoji: string
  label: string
  status: { here: boolean; text: string }
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className={status.here ? 'wheel-pick here' : 'wheel-pick'}
      onClick={onPick}
      disabled={status.here}
    >
      <span aria-hidden="true">{emoji}</span>
      <span className="wheel-pick-label">{label}</span>
      <small>{status.text}</small>
    </button>
  )
}

function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="wheel-sheet-layer">
      <button type="button" className="wheel-sheet-backdrop" onClick={onClose} aria-label="Fermer" />
      <div className="wheel-sheet" role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="sort-back" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>
        <div className="wheel-sheet-body">{children}</div>
      </div>
    </div>
  )
}
