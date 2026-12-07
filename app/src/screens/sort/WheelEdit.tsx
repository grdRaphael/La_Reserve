import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import type { TagDto } from '../../../shared/api'
import { TAGS_PATH, type WheelNode } from '../../../shared/wheelConfig'
import { editSlots, sortSlots, type WheelPlace } from '../../lib/editLayout'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer } from '../../lib/swipe'
import { useBallStyle } from '../../lib/useBallStyle'
import { useBubbleSize } from '../../lib/useBubbleSize'
import { collectedSubjects, type Offset, type Peek, shortLabel, wheelTrail } from '../../lib/wheel'
import { addNode, canAddFolder, childrenAt, nodeKey, removeAt, reorder } from '../../lib/wheelEdit'
import { movedOrder, nearestSlot } from '../../lib/wheelEditor'
import type { WheelStyleId } from '../../lib/wheelStyles'
import { Emoji } from '../../ui/Emoji'
import { PlusIcon, SlidersIcon } from '../settings/SettingsIcons'
import { AddSheet, type Chip } from '../wheel/AddSheet'
import { addChips, drawerChips } from '../wheel/addChips'
import { BubbleEditor, type BubbleTask } from '../wheel/BubbleEditor'
import type { BubbleFields } from '../wheel/BubbleSheet'
import { CaseSheets, type Sheet } from '../wheel/CaseSheets'
import { Library } from '../wheel/Library'
import { nodeLook, removedText } from '../wheel/nodeLook'
import { PlusMenu } from '../wheel/PlusMenu'
import { type TagStore, useWheelSaver } from '../wheel/useWheelSaver'
import { plateGradient } from './ArcWheel'
import { BubbleFace } from './Fan'
import { FolderDeco } from './FolderDeco'
import { OkButton } from './OkButton'
import { TagDrawer } from './TagDrawer'

/** Au-delà de ce déplacement (px), le doigt glisse la bulle au lieu de la toucher. */
const DRAG_START = 8
/** Appui long sur une bulle qui frémit déjà : ses options. */
const LONG_PRESS_MS = 500
/** Après l'appui long qui ouvre ce mode, le « clic » du doigt qui se lève ne compte pas. */
const SETTLE_MS = 350
/** Le tag qu'on ne pose pas retourne dans le tiroir. */
const HOME_MS = 280
/** La taille d'une bulle du tiroir. */
const DRAWER_BALL = 52

/** Les bulles « + » et réglages, au bout de la roue. */
const TOOLS = 2
const TOOL_COLOR = '#7A7396'

type Face = {
  label: string
  emoji?: string
  color: string
  folder?: boolean
  peek?: Peek[]
  icon?: ReactNode
}

type Entry =
  | { kind: 'back' }
  | { kind: 'plus' }
  | { kind: 'settings' }
  /** Le tag du tiroir, sous le doigt au-dessus de la roue. */
  | { kind: 'incoming'; chip: Chip }
  | { kind: 'node'; node: WheelNode; index: number }
  | { kind: 'auto'; subject: SubjectOption }
  /** Le dossier ou le tag qu'on est en train de créer. */
  | { kind: 'draft' }

/**
 * Modifier la roue sans quitter la photo (retour du 07/12, à l'essai), comme les apps de
 * l'iPhone : un appui long sur une bulle les fait toutes frémir, chacune avec son « − ». On
 * les glisse (le doigt de l'appui long peut continuer sa course). Au bout de la roue, « + »
 * (ajouter, créer un dossier, créer un tag) et les réglages (« Dossiers et tags »). En bas, le
 * tiroir des tags : on en glisse un sur la roue, ou une bulle dedans pour l'enlever. Seule
 * l'énorme bulle OK, au centre, termine : toucher le fond par erreur ne ferme pas. Dans « Mes
 * tags », qui se remplit tout seul, « − » supprime le tag.
 */
export function WheelEdit({
  wheelStyle,
  place,
  path,
  grabbed,
  onGrabEnd,
  onPath,
  onDone,
  store,
  tags,
  recent,
}: {
  wheelStyle: WheelStyleId
  place: WheelPlace
  path: string[]
  /** La bulle de l'appui long, tant que son doigt n'est pas levé (la clé de la case). */
  grabbed: string | null
  onGrabEnd: () => void
  onPath: (path: string[]) => void
  onDone: () => void
  store: TagStore
  /** Les tags perso, dans l'ordre de « Mes tags ». */
  tags: TagDto[]
  recent: string[]
}) {
  const { subjects, quickTags, counts } = store
  const { config, save, deleteTag, toast } = useWheelSaver(store)
  const bubble = useBubbleSize()
  const ball = useBallStyle()
  const drawer = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  /** Au premier affichage, les bulles sont là où elles étaient au tri, puis elles glissent. */
  const [settled, setSettled] = useState(false)
  const [frame, setFrame] = useState({ top: 66, drawer: 0 })
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [panel, setPanel] = useState<'menu' | 'add' | 'library' | null>(null)
  const [task, setTask] = useState<BubbleTask | null>(null)
  /** Le nom et l'icône en train d'être choisis : la bulle de la roue les montre déjà. */
  const [preview, setPreview] = useState<BubbleFields | null>(null)
  /** La bulle qu'on glisse : son centre, sa place visée, et si le doigt est sur le tiroir. */
  const [drag, setDrag] = useState<{ index: number; center: Offset; target: number; over: boolean } | null>(
    null,
  )
  /** Du doigt au centre de la bulle : elle reste prise là où on l'a attrapée. */
  const grip = useRef<Offset>({ x: 0, y: 0 })
  /**
   * Le tag qu'on sort du tiroir ; `target` : sa place sur la roue, ou null au-dessus du tiroir ;
   * `home` : on ne l'a pas posé, il y retourne.
   */
  const [incoming, setIncoming] = useState<{
    chip: Chip
    center: Offset
    target: number | null
    home?: boolean
  } | null>(null)
  const homing = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [, redraw] = useState(0)
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> | null } | null>(null)
  const swallowClick = useRef(false)
  const ready = useRef(performance.now() + SETTLE_MS)

  useEffect(() => {
    const update = () => redraw((count) => count + 1)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  useEffect(
    () => () => {
      if (press.current?.timer) clearTimeout(press.current.timer)
    },
    [],
  )

  const arc = wheelStyle === 'arc' || wheelStyle === 'arc-glass'
  const onRight = place.side === 'left'
  const data = { subjects, quickTags, counts }
  const inTags = path[0] === TAGS_PATH
  const nodes: WheelNode[] = inTags
    ? tags.map(({ id }) => ({ type: 'tag', id }))
    : (childrenAt(config, path) ?? [])
  const auto = collectedSubjects({ config, subjects, quickTags }).get(path.at(-1) ?? '') ?? []
  const trail = wheelTrail(config, path).filter(Boolean)
  const first = path.length > 0 ? 1 : 0

  // La roue tient entre le titre et le tiroir : on mesure les deux.
  // biome-ignore lint/correctness/useExhaustiveDependencies: le tiroir n'est pas là dans « Mes tags »
  useLayoutEffect(() => {
    const measure = () => {
      const top = Math.round(heading.current?.getBoundingClientRect().bottom ?? 62) + 4
      const height = drawer.current?.offsetHeight ?? 0
      setFrame((old) => (old.top === top && old.drawer === height ? old : { top, drawer: height }))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [inTags])
  useEffect(() => {
    const timer = requestAnimationFrame(() => requestAnimationFrame(() => setSettled(true)))
    return () => cancelAnimationFrame(timer)
  }, [])
  const drawerTop = window.innerHeight - frame.drawer
  const inDrawer = ({ y }: Offset) => frame.drawer > 0 && y > drawerTop

  const nodeEntries = nodes.map((node, index): Entry => ({ kind: 'node', node, index }))
  const entries: Entry[] = [
    ...(first ? [{ kind: 'back' } as const] : []),
    ...(drag ? movedOrder(nodeEntries, drag.index, drag.target) : nodeEntries),
    ...(task && !task.id ? [{ kind: 'draft' } as const] : []),
    ...auto.map((subject): Entry => ({ kind: 'auto', subject })),
    { kind: 'plus' },
    { kind: 'settings' },
  ]
  if (incoming && incoming.target !== null)
    entries.splice(first + incoming.target, 0, { kind: 'incoming', chip: incoming.chip })
  const slots = (settled ? editSlots : sortSlots)(wheelStyle, entries.length - TOOLS, TOOLS, place, bubble, {
    width: window.innerWidth,
    height: window.innerHeight,
    top: frame.top,
    bottom: Math.min(drawerTop - 12, window.innerHeight * 0.93),
  })
  const plusAt = slots.centers[entries.length - TOOLS] ?? { x: 0, y: 0 }

  /** La place visée parmi les `count` premières bulles. */
  const aim = (client: Offset, count = nodes.length) =>
    count === 0 ? 0 : nearestSlot(client, slots.centers, first, first + count) - first
  const clearPress = () => {
    if (press.current?.timer) clearTimeout(press.current.timer)
    press.current = null
  }
  const remove = (index: number) => {
    const node = nodes[index]
    if (!node) return
    if (inTags && node.type === 'tag') deleteTag(node.id)
    else save(removeAt(config, path, index), removedText(nodeLook(node, data).label, trail.at(-1)), true)
  }
  /** Où en est la bulle sous le doigt ; au-dessus du tiroir, elle garde sa place en attendant. */
  const dragTo = (index: number, client: Offset) => {
    const center = { x: client.x + grip.current.x, y: client.y + grip.current.y }
    const over = inDrawer(client)
    setDrag({ index, center, target: over ? index : aim(center), over })
  }
  /** Le doigt prend une bulle ; s'il est à côté (elle a bougé entre-temps), elle vient à son bord. */
  const hold = (item: Element | null | undefined, client: Offset) => {
    const box = item?.getBoundingClientRect()
    const away = box ? { x: box.x - client.x, y: box.y - client.y } : { x: 0, y: 0 }
    const reach = Math.min(1, slots.size / 2 / Math.max(1, Math.hypot(away.x, away.y)))
    grip.current = { x: away.x * reach, y: away.y * reach }
  }
  const drop = () => {
    if (drag?.over) remove(drag.index)
    else if (drag && drag.target !== drag.index) save(reorder(config, path, drag.index, drag.target))
    setDrag(null)
  }

  // ── Le doigt de l'appui long : il n'a pas quitté l'ancienne roue, on l'écoute depuis la page ──
  const follow = useRef({ move: (_: Offset) => {}, up: () => {} })
  const origin = useRef<Offset | null>(null)
  const grabbedIndex = grabbed ? nodes.findIndex((node) => nodeKey(node) === grabbed) : -1
  follow.current = {
    move: (client) => {
      origin.current ??= client
      const { x, y } = origin.current
      if (inTags || grabbedIndex < 0 || (!drag && Math.hypot(client.x - x, client.y - y) < DRAG_START)) return
      if (!drag) hold(layer.current?.querySelector(`[data-case="${CSS.escape(grabbed ?? '')}"]`), client)
      dragTo(grabbedIndex, client)
    },
    up: () => {
      ready.current = performance.now() + SETTLE_MS
      drop()
      onGrabEnd()
    },
  }
  const holding = grabbed !== null
  useEffect(() => {
    if (!holding) return
    const move = (event: PointerEvent) => follow.current.move({ x: event.clientX, y: event.clientY })
    const up = () => follow.current.up()
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    return () => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
  }, [holding])

  /** Les options d'une bulle ; un tag de « Mes tags » n'a que son nom et son icône. */
  const options = (index: number) => {
    const node = nodes[index]
    if (inTags && node?.type === 'tag') setTask({ kind: 'tag', path: null, id: node.id })
    else setSheet({ kind: 'case', index })
  }

  // ── Une bulle : toucher, appui long, ou glisser ──────────────────────────
  const handlers = (index: number) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      capturePointer(event)
      clearPress()
      swallowClick.current = false
      hold(event.currentTarget.closest('.edit-item'), { x: event.clientX, y: event.clientY })
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          press.current = null
          swallowClick.current = true
          options(index)
        }, LONG_PRESS_MS),
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = press.current
      if (!start) return
      const client = { x: event.clientX, y: event.clientY }
      if (inTags || (!drag && Math.hypot(client.x - start.x, client.y - start.y) < DRAG_START)) return
      if (start.timer) clearTimeout(start.timer)
      start.timer = null
      dragTo(index, client)
    },
    onPointerUp: () => {
      clearPress()
      if (!drag) return
      swallowClick.current = true
      drop()
    },
    onPointerCancel: () => {
      clearPress()
      setDrag(null)
    },
    onClick: () => {
      if (swallowClick.current || performance.now() < ready.current) {
        swallowClick.current = false
        return
      }
      const node = nodes[index]
      if (node?.type === 'folder') onPath([...path, node.id])
      else if (node?.type === 'tags') onPath([TAGS_PATH])
      else options(index)
    },
  })

  const face = (
    { label, emoji = '', color, folder = false, peek, icon }: Face,
    position: Offset,
    key: string,
  ) => {
    const glass = wheelStyle === 'arc-glass'
    const deco = (part: 'back' | 'front') =>
      folder && <FolderDeco part={part} peek={peek} style={glass ? 'moons' : undefined} />
    if (!arc) {
      return (
        <BubbleFace
          pathId={`wheel-edit-${key.replace(/[^a-z0-9]/gi, '-')}`}
          itemSize={slots.item}
          position={position}
          label={shortLabel(label)}
          emoji={emoji}
          icon={icon}
          folder={folder}
          peek={peek}
        />
      )
    }
    return (
      <span className="wheel-edit-arc">
        {deco('back')}
        <span
          className={glass ? 'arc-bubble wheel-edit-tile' : `arc-bubble ball ball-${ball}`}
          style={glass ? ({ '--plate': plateGradient(color) } as CSSProperties) : undefined}
        >
          {icon ?? <Emoji char={emoji} className="arc-emoji" />}
        </span>
        {deco('front')}
        <span className="arc-label">{label}</span>
      </span>
    )
  }

  /** Le « − » : en haut, loin de OK ; dans l'éventail, du côté opposé au nom. */
  const badge = (position: Offset): CSSProperties => {
    const angle = arc ? ((onRight ? -3 : -1) * Math.PI) / 4 : Math.atan2(-position.y, -position.x)
    const edge = slots.size / 2
    return { left: Math.cos(angle) * edge, top: Math.sin(angle) * edge }
  }

  const chips = useMemo(
    () => addChips({ config, path, subjects, counts, tags }),
    [config, path, subjects, counts, tags],
  )
  const inside = useMemo(() => drawerChips(chips), [chips])

  // ── Le tiroir : toucher un tag l'ajoute à la fin, le glisser le pose où on veut ──
  const addedText = (chip: Chip) => `« ${chip.look.label} » ${chip.moves ? 'déplacé ici' : 'ajouté'}`
  const lift = (chip: Chip, client: Offset, center: Offset) => {
    if (homing.current) clearTimeout(homing.current)
    setIncoming({ chip, center, target: inDrawer(client) ? null : aim(center, nodes.length + 1) })
  }
  /** Le tag qu'on ne pose pas retourne à sa place dans le tiroir, sous nos yeux. */
  const sendHome = () => {
    const key = CSS.escape(incoming?.chip.key ?? '')
    const box = drawer.current?.querySelector(`[data-chip="${key}"] .drawer-ball`)?.getBoundingClientRect()
    if (!incoming || !box) return setIncoming(null)
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    setIncoming({ chip: incoming.chip, center, target: null, home: true })
    homing.current = setTimeout(() => setIncoming(null), HOME_MS)
  }
  const land = () => {
    if (incoming?.target === null) return sendHome()
    if (incoming) {
      const { chip, target } = incoming
      const next = chip.add()
      const last = (childrenAt(next, path)?.length ?? 0) - 1
      save(last > target ? reorder(next, path, last, target) : next, addedText(chip), true)
    }
    setIncoming(null)
  }

  return createPortal(
    <>
      <div className="wheel-veil editing" aria-hidden="true" />
      {!inTags && (
        <TagDrawer
          ref={drawer}
          chips={inside}
          lifted={incoming?.chip.key ?? null}
          removing={drag ? (drag.over ? 'over' : 'ready') : null}
          onTap={(chip) => save(chip.add(), addedText(chip), true)}
          onLift={lift}
          onDrop={land}
          onCancel={sendHome}
        />
      )}
      <div
        ref={layer}
        className={[
          'wheel-edit',
          arc && `arc-layer ${onRight ? 'right' : 'left'}`,
          (drag || (incoming && !incoming.home)) && 'dragging',
        ]
          .filter(Boolean)
          .join(' ')}
        style={
          {
            '--size': `${slots.size}px`,
            '--bubble': `${slots.size}px`,
            bottom: frame.drawer,
          } as CSSProperties
        }
        role="dialog"
        aria-label="Modifier la roue"
      >
        <h2 key={path.join('/')} ref={heading} className="wheel-edit-title">
          {trail.at(-1) ?? 'Ma roue'}
        </h2>
        <OkButton
          shape={slots.ok}
          cut={arc ? (onRight ? 'right' : 'left') : null}
          ready={() => performance.now() >= ready.current}
          onPress={onDone}
        />
        <div className={wheelStyle === 'glass' ? 'wheel-edit-items fan glass' : 'wheel-edit-items fan'}>
          {entries.map((entry, slot) => {
            const point = slots.centers[slot] ?? { x: 0, y: 0 }
            const position = slots.anchor
              ? { x: point.x - slots.anchor.x, y: point.y - slots.anchor.y }
              : { x: 0, y: 0 }
            const size = slots.sizes[slot] ?? slots.size
            const at = {
              left: point.x,
              top: point.y,
              '--i': slot,
              '--size': `${size}px`,
              '--bubble': `${size}px`,
            }
            if (entry.kind === 'plus' || entry.kind === 'settings') {
              const plus = entry.kind === 'plus'
              const Icon = plus ? PlusIcon : SlidersIcon
              return (
                <button
                  key={entry.kind}
                  type="button"
                  className="edit-item tool"
                  style={{ ...at, '--item-color': TOOL_COLOR } as CSSProperties}
                  aria-label={plus ? 'Ajouter ou créer' : 'Dossiers et tags'}
                  aria-expanded={plus ? panel === 'menu' : undefined}
                  onClick={() => {
                    if (performance.now() < ready.current) return
                    setPanel(plus ? (panel === 'menu' ? null : 'menu') : 'library')
                  }}
                >
                  {face(
                    {
                      label: plus ? 'Ajouter' : 'Dossiers et tags',
                      color: TOOL_COLOR,
                      icon: <Icon size={Math.round(size * 0.5)} />,
                    },
                    position,
                    entry.kind,
                  )}
                </button>
              )
            }
            if (entry.kind === 'incoming') {
              // Sa place vide ; la bulle, elle, suit le doigt (plus bas).
              return (
                <div key="incoming" className="edit-item hole" style={at as CSSProperties}>
                  <span className={arc ? 'wheel-edit-arc' : 'wheel-edit-hole'} />
                </div>
              )
            }
            if (entry.kind === 'back') {
              return (
                <button
                  key={entry.kind}
                  type="button"
                  className="edit-item control"
                  style={{ ...at, '--item-color': '#5A5470' } as CSSProperties}
                  aria-label="Retour"
                  onClick={() => onPath(path.slice(0, -1))}
                >
                  {face({ label: 'Retour', emoji: '↩︎', color: '#5A5470' }, position, entry.kind)}
                </button>
              )
            }
            if (entry.kind === 'draft') {
              const look = preview ?? {
                label: '',
                emoji: task?.kind === 'tag' ? '🏷️' : '📁',
                color: '#9D7BD8',
              }
              return (
                <div
                  key="draft"
                  className="edit-item draft"
                  style={{ ...at, '--item-color': look.color } as CSSProperties}
                >
                  {face({ ...look, folder: task?.kind === 'folder' }, position, 'draft')}
                </div>
              )
            }
            if (entry.kind === 'auto') {
              const { subject } = entry
              const color = subject.color ?? '#8D99AE'
              return (
                <button
                  key={`auto-${subject.id}`}
                  type="button"
                  className="edit-item auto"
                  style={{ ...at, '--item-color': color } as CSSProperties}
                  aria-label={`${subject.label}, arrivé tout seul : le fixer`}
                  onClick={() =>
                    save(
                      addNode(config, path, { type: 'subject', id: subject.id }),
                      `« ${subject.label} » a maintenant sa place`,
                    )
                  }
                >
                  {face(
                    { label: subject.label, emoji: subject.emoji ?? '🏷️', color },
                    position,
                    `auto-${subject.id}`,
                  )}
                </button>
              )
            }
            const edited = preview && task?.id && 'id' in entry.node && entry.node.id === task.id
            const look = { ...nodeLook(entry.node, data), ...(edited && preview) }
            const held = drag?.index === entry.index ? drag : null
            const lifted = held !== null
            return (
              <div
                key={nodeKey(entry.node)}
                data-case={nodeKey(entry.node)}
                className={['edit-item', lifted && 'lifted', look.missing && 'missing']
                  .filter(Boolean)
                  .join(' ')}
                style={
                  {
                    ...at,
                    '--item-color': look.color,
                    ...(held && { left: held.center.x, top: held.center.y }),
                  } as CSSProperties
                }
              >
                <div className="edit-jiggle" style={{ animationDelay: `${(entry.index % 4) * -0.07}s` }}>
                  <button
                    type="button"
                    className="edit-bubble"
                    aria-label={entry.node.type === 'folder' ? `Ouvrir ${look.label}` : look.label}
                    {...handlers(entry.index)}
                  >
                    {face(look, position, nodeKey(entry.node))}
                  </button>
                  {!lifted && (
                    <button
                      type="button"
                      className="edit-remove"
                      style={badge(position)}
                      aria-label={`${inTags ? 'Supprimer' : 'Retirer'} ${look.label}`}
                      onClick={() => remove(entry.index)}
                    >
                      −
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {incoming && (
          <div
            className={`edit-item wheel-edit-incoming ${incoming.home ? 'homing' : 'lifted'}`}
            style={
              {
                left: incoming.center.x,
                top: incoming.center.y,
                '--home': DRAWER_BALL / slots.size,
                '--home-ms': `${HOME_MS}ms`,
                '--item-color': incoming.chip.look.color,
              } as CSSProperties
            }
          >
            {face(incoming.chip.look, { x: 0, y: -1 }, 'incoming')}
          </div>
        )}
        {panel === 'menu' && (
          <PlusMenu
            at={plusAt}
            bubble={slots.sizes.at(-1) ?? slots.size}
            onAdd={inTags ? undefined : () => setPanel('add')}
            onFolder={inTags || !canAddFolder(path) ? undefined : () => setTask({ kind: 'folder', path })}
            onTag={() => setTask({ kind: 'tag', path: inTags ? null : path })}
            onClose={() => setPanel(null)}
          />
        )}
      </div>

      {panel === 'add' && (
        <AddSheet
          title={trail.length > 0 ? `Ajouter dans « ${trail.at(-1)} »` : 'Ajouter à la roue'}
          {...chips}
          onAdd={(chip) =>
            save(chip.add(), `« ${chip.look.label} » ${chip.moves ? 'déplacé ici' : 'ajouté'}`, chip.moves)
          }
          onRemove={(chip) => save(chip.remove(), removedText(chip.look.label, trail.at(-1)), true)}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'library' && <Library store={store} recent={recent} onClose={() => setPanel(null)} />}
      {task && (
        <BubbleEditor
          key={JSON.stringify(task)}
          task={task}
          config={config}
          store={store}
          save={save}
          onPreview={setPreview}
          onClose={() => {
            setTask(null)
            setPreview(null)
          }}
        />
      )}
      <CaseSheets
        sheet={sheet}
        setSheet={setSheet}
        config={config}
        path={path}
        setPath={onPath}
        data={data}
        save={save}
        onEdit={setTask}
      />
      {/* Juste au-dessus des tags du tiroir : il ne cache ni le titre ni les bulles. */}
      <div className="wheel-edit-notice" style={{ '--drawer': `${frame.drawer}px` } as CSSProperties}>
        {toast}
      </div>
    </>,
    document.body,
  )
}
