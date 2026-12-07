import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TagDto } from '../../../shared/api'
import { TAGS_PATH, type WheelNode } from '../../../shared/wheelConfig'
import { arcLayout } from '../../lib/arcLayout'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer } from '../../lib/swipe'
import { useBallStyle } from '../../lib/useBallStyle'
import { useBubbleSize } from '../../lib/useBubbleSize'
import {
  bubbleDiameter,
  collectedSubjects,
  type FanSide,
  fanLayout,
  fitAnchor,
  fitItem,
  type Offset,
  shortLabel,
  wheelTrail,
} from '../../lib/wheel'
import { addNode, canAddFolder, childrenAt, nodeKey, removeAt, reorder } from '../../lib/wheelEdit'
import { movedOrder, nearestSlot } from '../../lib/wheelEditor'
import { ringLayout, type WheelStyleId } from '../../lib/wheelStyles'
import { Emoji } from '../../ui/Emoji'
import { PlusIcon, SlidersIcon } from '../settings/SettingsIcons'
import { AddSheet } from '../wheel/AddSheet'
import { addChips } from '../wheel/addChips'
import { BubbleEditor, type BubbleTask } from '../wheel/BubbleEditor'
import type { BubbleFields } from '../wheel/BubbleSheet'
import { CaseSheets, type Sheet } from '../wheel/CaseSheets'
import { Library } from '../wheel/Library'
import { nodeLook, removedText } from '../wheel/nodeLook'
import { PlusMenu } from '../wheel/PlusMenu'
import { type TagStore, useWheelSaver } from '../wheel/useWheelSaver'
import { plateGradient } from './ArcWheel'
import { BubbleFace } from './Fan'

/** Au-delà de ce déplacement (px), le doigt glisse la bulle au lieu de la toucher. */
const DRAG_START = 8
/** Appui long sur une bulle qui frémit déjà : ses options. */
const LONG_PRESS_MS = 500
/** Après l'appui long qui ouvre ce mode, le « clic » du doigt qui se lève ne compte pas. */
const SETTLE_MS = 350

/** D'où vient la roue ouverte : on garde exactement sa place. */
export type WheelPlace = {
  side: FanSide
  thumb: Offset
  box: { left: number; top: number; width: number; height: number }
}

/** La place de chaque bulle à l'écran, dans le style de roue choisi. */
function slotsFor(
  style: WheelStyleId,
  count: number,
  { side, thumb, box }: WheelPlace,
  bubble: { item: number; arc: { max: number; gap: number } },
) {
  if (style === 'arc' || style === 'arc-glass') {
    const arc = arcLayout(count, side, { width: window.innerWidth, height: window.innerHeight }, bubble.arc)
    return { centers: arc.centers, size: arc.size, item: arc.size, anchor: null, circle: arc.circle }
  }
  const layout = (item: number) => (style === 'ring' ? ringLayout(count, item) : fanLayout(count, side, item))
  const item = fitItem(bubble.item, layout, box)
  const positions = layout(item)
  const inBox = fitAnchor(thumb, positions, box, item)
  const anchor = { x: box.left + inBox.x, y: box.top + inBox.y }
  return {
    centers: positions.map((point) => ({ x: anchor.x + point.x, y: anchor.y + point.y })),
    size: bubbleDiameter(item),
    item,
    anchor,
    circle: null,
  }
}

/** Une bulle du centre : sa place, son diamètre et sa couleur. */
const spot = (at: Offset, size: number, color: string) =>
  ({ left: at.x, top: at.y, '--spot': `${size}px`, '--item-color': color }) as CSSProperties

/** La place libre entre le grand arc et le bord de l'écran, au milieu (voir arcLayout). */
const CRESCENT = 98

/**
 * Les bulles du centre (retour du 07/12) : la grosse OK, « + » et réglages, sans jamais couvrir
 * un « − ». Grand arc : dans le creux entre les bulles et le bord. Éventail : au départ du pouce,
 * les petites du côté libre. Anneau : OK au milieu, les petites juste en dessous.
 */
function centerFor(style: WheelStyleId, slots: ReturnType<typeof slotsFor>, onRight: boolean) {
  const { innerWidth: width, innerHeight: height } = window
  const out = onRight ? 1 : -1
  if (slots.circle) {
    const y = slots.circle.center.y
    const x = onRight ? width - CRESCENT / 2 + 2 : CRESCENT / 2 - 2
    const side = x + 6 * out
    return { ok: 76, tool: 52, at: { x, y }, plus: { x: side, y: y - 78 }, settings: { x: side, y: y + 78 } }
  }
  const { anchor } = slots
  if (style === 'ring') {
    const lowest = Math.max(anchor.y, ...slots.centers.map((point) => point.y))
    const y = Math.min(lowest + slots.size / 2 + 56, height - 60)
    return {
      ok: 60,
      tool: 48,
      at: anchor,
      plus: { x: anchor.x - 32, y },
      settings: { x: anchor.x + 32, y },
    }
  }
  const at = { x: onRight ? Math.min(anchor.x, width - 76) : Math.max(anchor.x, 76), y: anchor.y }
  const side = at.x + 46 * out
  return { ok: 64, tool: 44, at, plus: { x: side, y: at.y - 42 }, settings: { x: side, y: at.y + 42 } }
}

type Entry =
  | { kind: 'back' }
  | { kind: 'done' }
  | { kind: 'node'; node: WheelNode; index: number }
  | { kind: 'auto'; subject: SubjectOption }
  /** Le dossier ou le tag qu'on est en train de créer. */
  | { kind: 'draft' }

/**
 * Modifier la roue sans quitter la photo (retour du 07/12, à l'essai), comme les apps de
 * l'iPhone : un appui long sur une bulle les fait toutes frémir, chacune avec son « − ». On
 * les glisse (le doigt de l'appui long peut continuer sa course), « + » ouvre un petit menu
 * (ajouter, créer un dossier, créer un tag), les curseurs mènent à « Dossiers et tags ». Seule la
 * grosse bulle OK, au centre, termine : toucher le fond par erreur ne ferme plus. Dans « Mes tags », qui se remplit tout seul, « − » supprime le tag.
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
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [panel, setPanel] = useState<'menu' | 'add' | 'library' | null>(null)
  const [task, setTask] = useState<BubbleTask | null>(null)
  /** Le nom et l'icône en train d'être choisis : la bulle de la roue les montre déjà. */
  const [preview, setPreview] = useState<BubbleFields | null>(null)
  const [drag, setDrag] = useState<{ index: number; client: Offset; target: number } | null>(null)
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

  const nodeEntries = nodes.map((node, index): Entry => ({ kind: 'node', node, index }))
  const entries: Entry[] = [
    ...(first ? [{ kind: 'back' } as const] : []),
    ...(drag ? movedOrder(nodeEntries, drag.index, drag.target) : nodeEntries),
    ...(task && !task.id ? [{ kind: 'draft' } as const] : []),
    ...auto.map((subject): Entry => ({ kind: 'auto', subject })),
    // Dans l'éventail et l'anneau, la place de « Fermer » reste vide : rien ne bouge.
    ...(arc ? [] : [{ kind: 'done' } as const]),
  ]
  const slots = slotsFor(wheelStyle, entries.length, place, bubble)
  const center = centerFor(wheelStyle, slots, onRight)

  const aim = (client: Offset) =>
    nodes.length === 0 ? 0 : nearestSlot(client, slots.centers, first, first + nodes.length) - first
  const clearPress = () => {
    if (press.current?.timer) clearTimeout(press.current.timer)
    press.current = null
  }
  const drop = () => {
    if (drag && drag.target !== drag.index) save(reorder(config, path, drag.index, drag.target))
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
      setDrag({ index: grabbedIndex, client, target: aim(client) })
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
      setDrag({ index, client, target: aim(client) })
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
    label: string,
    emoji: string,
    color: string,
    position: Offset,
    key: string,
    folder = false,
  ) =>
    arc ? (
      <span className="wheel-edit-arc">
        {folder && (
          <span
            className={wheelStyle === 'arc-glass' ? 'folder-plate is-frame' : 'folder-plate'}
            aria-hidden="true"
          />
        )}
        {wheelStyle === 'arc-glass' ? (
          <span
            className="arc-bubble wheel-edit-tile"
            style={{ '--plate': plateGradient(color) } as CSSProperties}
          >
            <Emoji char={emoji} className="arc-emoji" />
          </span>
        ) : (
          <span className={`arc-bubble ball ball-${ball}`}>
            <Emoji char={emoji} className="arc-emoji" />
          </span>
        )}
        <span className="arc-label">{label}</span>
      </span>
    ) : (
      <BubbleFace
        pathId={`wheel-edit-${key.replace(/[^a-z0-9]/gi, '-')}`}
        itemSize={slots.item}
        position={position}
        label={shortLabel(label)}
        emoji={emoji}
        folder={folder}
      />
    )

  /** Le « − » : en haut à gauche comme sur l'iPhone ; dans l'éventail, du côté opposé au nom. */
  const badge = (position: Offset): CSSProperties => {
    const angle = arc ? (-3 * Math.PI) / 4 : Math.atan2(-position.y, -position.x)
    const edge = slots.size / 2
    return { left: Math.cos(angle) * edge, top: Math.sin(angle) * edge }
  }

  const chips = addChips({ config, path, subjects, counts, tags })
  const finish = () => {
    if (performance.now() >= ready.current) onDone()
  }

  return createPortal(
    <>
      <div className="wheel-veil editing" aria-hidden="true" />
      <div
        className={['wheel-edit', arc && `arc-layer ${onRight ? 'right' : 'left'}`, drag && 'dragging']
          .filter(Boolean)
          .join(' ')}
        style={{ '--size': `${slots.size}px`, '--bubble': `${slots.size}px` } as CSSProperties}
        role="dialog"
        aria-label="Modifier la roue"
      >
        <h2 key={path.join('/')} className="wheel-edit-title">
          {trail.at(-1) ?? 'Ma roue'}
        </h2>
        <div className={wheelStyle === 'glass' ? 'wheel-edit-items fan glass' : 'wheel-edit-items fan'}>
          {entries.map((entry, slot) => {
            const point = slots.centers[slot] ?? { x: 0, y: 0 }
            const position = slots.anchor
              ? { x: point.x - slots.anchor.x, y: point.y - slots.anchor.y }
              : { x: 0, y: 0 }
            const at = { left: point.x, top: point.y, '--i': slot }
            if (entry.kind === 'done') return null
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
                  {face('Retour', '↩︎', '#5A5470', position, entry.kind)}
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
                  {face(look.label, look.emoji, look.color, position, 'draft', task?.kind === 'folder')}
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
                  {face(subject.label, subject.emoji ?? '🏷️', color, position, `auto-${subject.id}`)}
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
                className={['edit-item', lifted && 'lifted', look.missing && 'missing']
                  .filter(Boolean)
                  .join(' ')}
                style={
                  {
                    ...at,
                    '--item-color': look.color,
                    ...(held && { left: held.client.x, top: held.client.y }),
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
                    {face(look.label, look.emoji, look.color, position, nodeKey(entry.node), look.folder)}
                  </button>
                  {!lifted && (
                    <button
                      type="button"
                      className="edit-remove"
                      style={badge(position)}
                      aria-label={`${inTags ? 'Supprimer' : 'Retirer'} ${look.label}`}
                      onClick={() => {
                        if (inTags && entry.node.type === 'tag') deleteTag(entry.node.id)
                        else
                          save(
                            removeAt(config, path, entry.index),
                            removedText(look.label, trail.at(-1)),
                            true,
                          )
                      }}
                    >
                      −
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="wheel-edit-center">
          {panel === 'menu' && (
            <PlusMenu
              at={center.plus}
              bubble={center.tool}
              onAdd={inTags ? undefined : () => setPanel('add')}
              onFolder={inTags || !canAddFolder(path) ? undefined : () => setTask({ kind: 'folder', path })}
              onTag={() => setTask({ kind: 'tag', path: inTags ? null : path })}
              onClose={() => setPanel(null)}
            />
          )}
          <button
            type="button"
            className={`wheel-edit-tool ball ball-${ball}`}
            style={spot(center.plus, center.tool, '#7A7396')}
            aria-label="Ajouter ou créer"
            aria-expanded={panel === 'menu'}
            onClick={() => setPanel(panel === 'menu' ? null : 'menu')}
          >
            <PlusIcon size={center.tool / 2} />
          </button>
          <button
            type="button"
            className={`wheel-edit-ok ball ball-${ball}`}
            style={spot(center.at, center.ok, '#35B56A')}
            aria-label="Terminer"
            onClick={finish}
          >
            OK
          </button>
          <button
            type="button"
            className={`wheel-edit-tool ball ball-${ball}`}
            style={spot(center.settings, center.tool, '#7A7396')}
            aria-label="Dossiers et tags"
            onClick={() => setPanel('library')}
          >
            <SlidersIcon size={center.tool / 2} />
          </button>
        </div>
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
      {toast}
    </>,
    document.body,
  )
}
