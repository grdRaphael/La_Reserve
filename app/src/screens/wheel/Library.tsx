import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CUSTOM_LABEL, TAGS_PATH, type WheelFolder, type WheelNode } from '../../../shared/wheelConfig'
import { useSubjects } from '../../lib/useSubjects'
import { resetWheelConfig } from '../../lib/useWheelConfig'
import { collectedSubjects, folderAt, wheelTrail } from '../../lib/wheel'
import {
  addNode,
  canAddFolder,
  childrenAt,
  deleteFolder,
  hideSubject,
  isBuiltInFolder,
  nodeKey,
  placementOf,
  removeAt,
  removedSubjects,
  restoreFolder,
  shelvedFolders,
} from '../../lib/wheelEdit'
import {
  BinIcon,
  ChevronLeftIcon,
  FolderPlusIcon,
  ListIcon,
  PencilIcon,
  ResetIcon,
  TagIcon,
} from '../settings/SettingsIcons'
import { AddSheet } from './AddSheet'
import { addChips, rankedTags } from './addChips'
import { BubbleEditor, type BubbleTask } from './BubbleEditor'
import { folderDetail, nodeLook, removedText } from './nodeLook'
import { Ball, Chevron, Group, Mark, MenuRow } from './rows'
import { type TagStore, useWheelSaver } from './useWheelSaver'

/**
 * « Dossiers et tags » (retour du 07/12), à la place de la page « Ma roue » : la liste des
 * dossiers, et les tags de chacun. « − » rouge enlève de la roue, « + » vert remet. Ce qu'on a
 * créé se supprime en glissant sa ligne vers la gauche.
 */
export function Library({
  store,
  recent,
  onClose,
}: {
  store: TagStore
  recent: string[]
  onClose: () => void
}) {
  const { config, custom, save, deleteTag, toast } = useWheelSaver(store)
  const [page, setPage] = useState<string[]>([])
  const [direction, setDirection] = useState<'enter' | 'push' | 'pop'>('enter')
  const [task, setTask] = useState<BubbleTask | null>(null)
  /** Tous les tags, pour en mettre dans le dossier ouvert. */
  const [choosing, setChoosing] = useState(false)
  const back = useRef<HTMLButtonElement>(null)

  const inTags = page[0] === TAGS_PATH
  // Le dossier ouvert a pu disparaître (supprimé, retiré) : retour à la première page.
  const path = !inTags && childrenAt(config, page) === null ? [] : page
  const folder = inTags ? null : folderAt(config, path)
  const nodes = inTags ? [] : (childrenAt(config, path) ?? [])
  const tags = rankedTags(store.quickTags, recent)
  const loose = collectedSubjects({ config, subjects: store.subjects, quickTags: store.quickTags })
  const auto = folder ? (loose.get(folder.id) ?? []) : []
  const removed = removedSubjects(config, store.subjects).get(folder?.id ?? '') ?? []

  const go = (next: string[]) => {
    setDirection(next.length > path.length ? 'push' : 'pop')
    setPage(next)
  }
  const leave = () => {
    if (choosing) setChoosing(false)
    else if (path.length > 0) go(path.slice(0, -1))
    else onClose()
  }

  const leaving = useRef(leave)
  leaving.current = leave
  useEffect(() => {
    back.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      leaving.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const remove = (node: WheelNode) =>
    save(
      removeAt(
        config,
        path,
        nodes.findIndex((item) => nodeKey(item) === nodeKey(node)),
      ),
      removedText(nodeLook(node, store).label, folder?.label),
      true,
    )
  const trashFolder = (target: WheelFolder) =>
    save(deleteFolder(config, target.id), `Dossier « ${target.label} » supprimé`, true)
  const isMine = (id: string) =>
    store.quickTags.some((tag) => tag.id === id) ||
    store.subjects.some((tag) => tag.id === id && tag.isCustom === true)

  const folderRow = (node: WheelFolder) => (
    <Row
      key={nodeKey(node)}
      mark={{ on: true, onClick: () => remove(node) }}
      look={{ ...nodeLook(node, store), detail: folderDetail(node, loose.get(node.id)?.length) }}
      chevron
      onOpen={() => go([...path, node.id])}
      onTrash={isBuiltInFolder(node) ? undefined : () => trashFolder(node)}
    />
  )
  const tagRow = (node: WheelNode) => (
    <Row
      key={nodeKey(node)}
      mark={{ on: true, onClick: () => remove(node) }}
      look={nodeLook(node, store)}
      onOpen={
        node.type === 'tags'
          ? () => go([TAGS_PATH])
          : node.type === 'tag'
            ? () => setTask({ kind: 'tag', path, id: node.id })
            : undefined
      }
      chevron={node.type === 'tags'}
      onTrash={'id' in node && isMine(node.id) ? () => deleteTag(node.id) : undefined}
    />
  )
  const missing = ([{ type: 'tags' }, { type: 'search' }] as const).filter(
    (node) => placementOf(config, node.type) === null,
  )
  const shelf = shelvedFolders(config)
  const folderNodes = nodes.filter((node) => node.type === 'folder' || node.type === 'tags')
  const tagNodes = nodes.filter((node) => node.type !== 'folder' && node.type !== 'tags')

  const removedRows = removed.map((subject) => (
    <Row
      key={`removed-${subject.id}`}
      mark={{
        on: false,
        onClick: () =>
          save(addNode(config, path, { type: 'subject', id: subject.id }), `« ${subject.label} » remis`),
      }}
      look={nodeLook({ type: 'subject', id: subject.id }, store)}
    />
  ))

  return createPortal(
    <>
      <div className="settings library" role="dialog" aria-modal="true" aria-labelledby="library-title">
        <header className="settings-bar">
          <button
            ref={back}
            type="button"
            className="settings-back"
            aria-label={path.length > 0 ? 'Retour' : 'Fermer'}
            onClick={leave}
          >
            <ChevronLeftIcon size={24} />
          </button>
          <h1 id="library-title" className="settings-bar-title">
            {inTags ? CUSTOM_LABEL : (wheelTrail(config, path).at(-1) ?? 'Dossiers et tags')}
          </h1>
          <span aria-hidden="true" />
        </header>

        <div key={path.join('/')} className={`settings-scroll is-${direction} library-scroll`}>
          {inTags && (
            <Group
              footer={
                tags.length > 0
                  ? 'Touche un tag pour changer son nom ou son icône. Glisse-le vers la gauche pour le supprimer.'
                  : undefined
              }
            >
              {tags.map((tag) => (
                <Row
                  key={tag.id}
                  look={nodeLook({ type: 'tag', id: tag.id }, store)}
                  onOpen={() => setTask({ kind: 'tag', path: null, id: tag.id })}
                  onTrash={() => deleteTag(tag.id)}
                />
              ))}
              <NewTag onClick={() => setTask({ kind: 'tag', path: null })} />
            </Group>
          )}

          {!inTags && (
            <>
              {folder && (
                <Group>
                  <Row
                    look={{ ...nodeLook(folder, store), detail: 'Changer le nom ou l’icône' }}
                    end={<PencilIcon size={20} />}
                    onOpen={() => setTask({ kind: 'folder', path: path.slice(0, -1), id: folder.id })}
                  />
                </Group>
              )}

              {(folderNodes.length > 0 || canAddFolder(path)) && (
                <Group
                  title={folder ? 'Dossiers dedans' : 'Dossiers'}
                  footer={
                    folder
                      ? undefined
                      : '− enlève de la roue, sans rien perdre. Un dossier que tu as créé se supprime en le glissant vers la gauche.'
                  }
                >
                  {folderNodes.map((node) => (node.type === 'folder' ? folderRow(node) : tagRow(node)))}
                  {canAddFolder(path) && (
                    <MenuRow
                      icon={<FolderPlusIcon />}
                      tone="blue"
                      label="Nouveau dossier"
                      onClick={() => setTask({ kind: 'folder', path })}
                    />
                  )}
                </Group>
              )}

              {(folder || tagNodes.length > 0) && (
                <Group title={folder ? 'Tags' : 'Aussi sur la première roue'}>
                  {tagNodes.map(tagRow)}
                  {auto.map((subject) => (
                    <Row
                      key={`auto-${subject.id}`}
                      mark={{
                        on: true,
                        onClick: () =>
                          save(
                            hideSubject(config, subject.id),
                            removedText(subject.label, folder?.label),
                            true,
                          ),
                      }}
                      look={nodeLook({ type: 'subject', id: subject.id }, store)}
                      onTrash={isMine(subject.id) ? () => deleteTag(subject.id) : undefined}
                    />
                  ))}
                  {folder && (
                    <>
                      <MenuRow
                        icon={<ListIcon />}
                        tone="green"
                        label="Ajouter un tag existant"
                        onClick={() => setChoosing(true)}
                      />
                      <NewTag onClick={() => setTask({ kind: 'tag', path })} />
                    </>
                  )}
                </Group>
              )}

              {folder && removedRows.length > 0 && <Group title="Hors de la roue">{removedRows}</Group>}

              {!folder && shelf.length + missing.length + removedRows.length > 0 && (
                <Group title="Hors de la roue">
                  {shelf.map((item) => (
                    <Row
                      key={`shelf-${item.id}`}
                      mark={{
                        on: false,
                        onClick: () =>
                          save(restoreFolder(config, [], item.id), `« ${item.label} » remis sur la roue`),
                      }}
                      look={nodeLook(item, store)}
                      onTrash={isBuiltInFolder(item) ? undefined : () => trashFolder(item)}
                    />
                  ))}
                  {missing.map((node) => (
                    <Row
                      key={node.type}
                      mark={{
                        on: false,
                        onClick: () =>
                          save(addNode(config, [], node), `« ${nodeLook(node, store).label} » remis`),
                      }}
                      look={nodeLook(node, store)}
                      chevron={node.type === 'tags'}
                      onOpen={node.type === 'tags' ? () => go([TAGS_PATH]) : undefined}
                    />
                  ))}
                  {removedRows}
                </Group>
              )}

              {!folder && (
                <Group footer="Tes tags restent dans « Mes tags ».">
                  <MenuRow
                    icon={<ResetIcon />}
                    tone="red"
                    label="Remettre la roue de départ"
                    disabled={!custom}
                    onClick={() => {
                      if (window.confirm('Revenir à la roue de départ ? Tes dossiers seront perdus.'))
                        void resetWheelConfig()
                    }}
                  />
                </Group>
              )}
            </>
          )}
        </div>
      </div>
      {choosing && folder && (
        <AddSheet
          title={`Tags de « ${folder.label} »`}
          {...addChips({ config, path, subjects: store.subjects, counts: store.counts, tags })}
          folders={[]}
          others={[]}
          flat
          onAdd={(chip) => save(chip.add(), `« ${chip.look.label} » ajouté`, true)}
          onRemove={(chip) => save(chip.remove(), removedText(chip.look.label, folder.label), true)}
          onClose={() => setChoosing(false)}
        />
      )}
      {task && (
        <BubbleEditor
          key={JSON.stringify(task)}
          task={task}
          config={config}
          store={store}
          save={save}
          onClose={() => setTask(null)}
        />
      )}
      {toast}
    </>,
    document.body,
  )
}

/** « Dossiers et tags » ouvert depuis l'accueil ou les Réglages. */
export function LibraryScreen({ onClose }: { onClose: () => void }) {
  const store = useSubjects()
  return <Library store={store} recent={store.recentQuick} onClose={onClose} />
}

function NewTag({ onClick }: { onClick: () => void }) {
  return <MenuRow icon={<TagIcon />} tone="green" label="Nouveau tag" onClick={onClick} />
}

/**
 * Une ligne : « − » ou « + », la bulle, son nom. Ce qu'on a créé se glisse vers la gauche : c'est
 * un vrai défilement qui s'aimante (CSS), donc le geste a l'élan de l'iPhone.
 */
function Row({
  mark,
  look,
  chevron,
  end,
  onOpen,
  onTrash,
}: {
  mark?: { on: boolean; onClick: () => void }
  look: { emoji: string; label: string; color: string; detail: string; folder?: boolean }
  chevron?: boolean
  end?: ReactNode
  onOpen?: () => void
  onTrash?: () => void
}) {
  const content = (
    <>
      <Ball emoji={look.emoji} color={look.color} folder={look.folder} />
      <span className="settings-text">
        <span className="settings-label">{look.label}</span>
        <span className="settings-detail">{look.detail}</span>
      </span>
      {end && <span className="settings-chevron">{end}</span>}
      {chevron && <Chevron />}
    </>
  )
  return (
    <div className={onTrash ? 'lib-row can-trash' : 'lib-row'}>
      <div className="settings-row add-row">
        {mark && <Mark on={mark.on} label={look.label} onClick={mark.onClick} />}
        {onOpen ? (
          <button type="button" className="add-row-main" onClick={onOpen}>
            {content}
          </button>
        ) : (
          <div className="add-row-main">{content}</div>
        )}
      </div>
      {onTrash && (
        <button type="button" className="lib-trash" aria-label={`Supprimer ${look.label}`} onClick={onTrash}>
          <BinIcon size={24} />
        </button>
      )}
    </div>
  )
}
