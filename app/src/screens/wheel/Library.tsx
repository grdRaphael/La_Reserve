import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CUSTOM_LABEL, TAGS_PATH, type WheelFolder, type WheelNode } from '../../../shared/wheelConfig'
import { normalize } from '../../lib/subjectSuggestions'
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
  EyeOffIcon,
  FolderPlusIcon,
  ListIcon,
  MergeIcon,
  PencilIcon,
  ResetIcon,
  SearchIcon,
  TagIcon,
} from '../settings/SettingsIcons'
import { AddSheet } from './AddSheet'
import { addChips, rankedTags } from './addChips'
import { BubbleEditor, type BubbleTask } from './BubbleEditor'
import { folderDetail, nodeLook, plural, removedText } from './nodeLook'
import { Ball, Chevron, Group, Mark, MenuRow } from './rows'
import { type TagStore, useMaskedTags, useWheelSaver } from './useWheelSaver'

/**
 * « Dossiers et tags » (retour du 07/12), à la place de la page « Ma roue » : la liste des
 * dossiers, et les tags de chacun. « − » rouge enlève de la roue, « + » vert remet. Glisser une
 * ligne vers la gauche montre le reste : fusionner et supprimer ce qu'on a créé, masquer un tag
 * fourni (revue du 07/12, à la place de la page « Tous les tags »).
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
  const saver = useWheelSaver(store)
  const { config, custom, save, deleteTag, mergeTag, toast } = saver
  const { masked, mask, unmask } = useMaskedTags(store, saver)
  const [page, setPage] = useState<string[]>([])
  const [direction, setDirection] = useState<'enter' | 'push' | 'pop'>('enter')
  const [task, setTask] = useState<BubbleTask | null>(null)
  /** Tous les tags, pour en mettre dans le dossier ouvert. */
  const [choosing, setChoosing] = useState(false)
  /** Le tag à fusionner avec un autre. */
  const [merging, setMerging] = useState<string | null>(null)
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
    else if (merging) {
      setDirection('pop')
      setMerging(null)
    } else if (path.length > 0) go(path.slice(0, -1))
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

  const binned = (onClick: () => void): Action => ({
    label: 'Supprimer',
    tone: 'red',
    icon: <BinIcon size={24} />,
    onClick,
  })
  /** Ce que montre un tag glissé vers la gauche. */
  const tagActions = (id: string): Action[] => {
    if (isMine(id))
      return [
        {
          label: 'Fusionner',
          tone: 'blue',
          icon: <MergeIcon size={24} />,
          onClick: () => {
            setDirection('push')
            setMerging(id)
          },
        },
        binned(() => deleteTag(id)),
      ]
    const subject = store.subjects.find((tag) => tag.id === id)
    if (!subject) return []
    return [
      {
        label: 'Masquer',
        tone: 'gray',
        icon: <EyeOffIcon size={24} />,
        onClick: () => void mask(subject),
      },
    ]
  }
  const merged = [...store.quickTags, ...store.subjects].find((tag) => tag.id === merging)

  const folderRow = (node: WheelFolder) => (
    <Row
      key={nodeKey(node)}
      mark={{ on: true, onClick: () => remove(node) }}
      look={{ ...nodeLook(node, store), detail: folderDetail(node, loose.get(node.id)?.length) }}
      chevron
      onOpen={() => go([...path, node.id])}
      actions={isBuiltInFolder(node) ? [] : [binned(() => trashFolder(node))]}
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
          : 'id' in node && isMine(node.id)
            ? () => setTask({ kind: 'tag', path, id: node.id })
            : undefined
      }
      chevron={node.type === 'tags'}
      actions={'id' in node ? tagActions(node.id) : []}
    />
  )
  const missing = ([{ type: 'tags' }, { type: 'search' }] as const).filter(
    (node) => placementOf(config, node.type) === null,
  )
  const shelf = shelvedFolders(config)
  const folderNodes = nodes.filter((node) => node.type === 'folder' || node.type === 'tags')
  // Un tag masqué ou supprimé ailleurs n'a plus de nom : on ne le montre pas.
  const tagNodes = nodes.filter(
    (node) => node.type !== 'folder' && node.type !== 'tags' && !nodeLook(node, store).missing,
  )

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
            aria-label={path.length > 0 || merged ? 'Retour' : 'Fermer'}
            onClick={leave}
          >
            <ChevronLeftIcon size={24} />
          </button>
          <h1 id="library-title" className="settings-bar-title">
            {merged
              ? 'Fusionner'
              : inTags
                ? CUSTOM_LABEL
                : (wheelTrail(config, path).at(-1) ?? 'Dossiers et tags')}
          </h1>
          <span aria-hidden="true" />
        </header>

        <div
          key={merged ? `merge-${merged.id}` : path.join('/')}
          className={`settings-scroll is-${direction} library-scroll`}
        >
          {merged && (
            <MergeList
              tag={merged}
              photos={'photoCount' in merged ? Number(merged.photoCount) : (store.counts[merged.id] ?? 0)}
              store={store}
              onMerge={(into) => {
                setDirection('pop')
                setMerging(null)
                void mergeTag(merged, into)
              }}
            />
          )}

          {inTags && !merged && (
            <Group
              footer={
                tags.length > 0
                  ? 'Touche un tag pour changer son nom ou son icône. Glisse-le vers la gauche pour le fusionner avec un autre ou le supprimer.'
                  : undefined
              }
            >
              {tags.map((tag) => (
                <Row
                  key={tag.id}
                  look={nodeLook({ type: 'tag', id: tag.id }, store)}
                  onOpen={() => setTask({ kind: 'tag', path: null, id: tag.id })}
                  actions={tagActions(tag.id)}
                />
              ))}
              <NewTag onClick={() => setTask({ kind: 'tag', path: null })} />
            </Group>
          )}

          {!inTags && !merged && (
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
                <Group
                  title={folder ? 'Tags' : 'Aussi sur la première roue'}
                  footer={
                    folder
                      ? 'Glisse un tag vers la gauche pour le masquer, ou pour fusionner ou supprimer un des tiens.'
                      : undefined
                  }
                >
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
                      onOpen={
                        isMine(subject.id) ? () => setTask({ kind: 'tag', path, id: subject.id }) : undefined
                      }
                      actions={tagActions(subject.id)}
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
                      actions={isBuiltInFolder(item) ? [] : [binned(() => trashFolder(item))]}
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

              {!folder && masked.length > 0 && (
                <Group
                  title="Tags masqués"
                  footer="Ils ne sont plus proposés pendant le tri, mais restent sur leurs photos."
                >
                  {masked.map((tag) => (
                    <Row
                      key={tag.id}
                      mark={{ on: false, onClick: () => void unmask(tag) }}
                      look={nodeLook({ type: 'tag', id: tag.id }, { ...store, quickTags: [tag] })}
                    />
                  ))}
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

/** Avec quel tag fusionner celui-ci : un tag du même genre (sujet, ou tag à soi). */
function MergeList({
  tag,
  photos,
  store,
  onMerge,
}: {
  tag: { id: string; label: string }
  photos: number
  store: TagStore
  onMerge: (into: { id: string; label: string }) => void
}) {
  const [query, setQuery] = useState('')
  const type = store.subjects.some(({ id }) => id === tag.id) ? 'subject' : 'tag'
  const wanted = normalize(query.trim())
  const others = (type === 'subject' ? store.subjects : store.quickTags)
    .filter(({ id, label }) => id !== tag.id && normalize(label).includes(wanted))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  return (
    <>
      <label className="add-search">
        <SearchIcon size={18} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Chercher un tag"
          aria-label="Chercher le tag qui reste"
        />
      </label>
      {others.length > 0 ? (
        <Group
          title={`« ${tag.label} » devient…`}
          footer={`${photos > 0 ? `${plural(photos, 'photo')} à reclasser. ` : ''}« ${tag.label} » disparaît ensuite.`}
        >
          {others.map((other) => (
            <Row
              key={other.id}
              look={nodeLook({ type, id: other.id }, store)}
              chevron
              onOpen={() => {
                const message = `« ${tag.label} » va disparaître${photos > 0 ? `, et ${plural(photos, 'photo')} auront le tag « ${other.label} » à la place` : ''}. C’est définitif.`
                if (window.confirm(message)) onMerge(other)
              }}
            />
          ))}
        </Group>
      ) : (
        <p className="settings-footer">
          {wanted ? 'Rien à ce nom.' : 'Aucun autre tag avec qui le fusionner.'}
        </p>
      )}
    </>
  )
}

/** Un bouton caché derrière une ligne, qu'on découvre en la glissant vers la gauche. */
type Action = { label: string; tone: 'red' | 'blue' | 'gray'; icon: ReactNode; onClick: () => void }

/**
 * Une ligne : « − » ou « + », la bulle, son nom. Elle se glisse vers la gauche : c'est un vrai
 * défilement qui s'aimante (CSS), donc le geste a l'élan de l'iPhone.
 */
function Row({
  mark,
  look,
  chevron,
  end,
  onOpen,
  actions = [],
}: {
  mark?: { on: boolean; onClick: () => void }
  look: { emoji: string; label: string; color: string; detail: string; folder?: boolean }
  chevron?: boolean
  end?: ReactNode
  onOpen?: () => void
  actions?: Action[]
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
    <div className={actions.length > 0 ? 'lib-row can-slide' : 'lib-row'}>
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
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          className={`lib-action is-${action.tone}`}
          aria-label={`${action.label} ${look.label}`}
          onClick={action.onClick}
        >
          {action.icon}
          {action.label}
        </button>
      ))}
    </div>
  )
}
