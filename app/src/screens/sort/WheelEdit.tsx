import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TagDto } from '../../../shared/api'
import type { WheelConfig, WheelNode } from '../../../shared/wheelConfig'
import { arcLayout } from '../../lib/arcLayout'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer } from '../../lib/swipe'
import { useBallStyle } from '../../lib/useBallStyle'
import { useBubbleSize } from '../../lib/useBubbleSize'
import { saveWheelConfig, useWheelConfig } from '../../lib/useWheelConfig'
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
import { CaseSheets, type Sheet } from '../wheel/CaseSheets'
import { nodeLook } from '../wheel/nodeLook'
import { plateGradient } from './ArcWheel'
import { BubbleFace } from './Fan'
import { WheelTitle } from './WheelTitle'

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

type Entry =
  | { kind: 'back' }
  | { kind: 'done' }
  | { kind: 'node'; node: WheelNode; index: number }
  | { kind: 'auto'; subject: SubjectOption }

/**
 * Modifier la roue sans quitter la photo (retour du 07/12, à l'essai), comme les apps de
 * l'iPhone : un appui long sur une bulle les fait toutes frémir, chacune avec son « − ». On
 * les glisse (le doigt de l'appui long peut continuer sa course), « + » ouvre le panneau
 * d'ajout, les curseurs mènent à « Ma roue », OK ou un toucher à côté termine.
 */
export function WheelEdit({
  wheelStyle,
  place,
  path,
  grabbed,
  onGrabEnd,
  onPath,
  onDone,
  onOpenWheel,
  subjects,
  counts,
  quickTags,
  tags,
  addQuickTag,
}: {
  wheelStyle: WheelStyleId
  place: WheelPlace
  path: string[]
  /** La bulle de l'appui long, tant que son doigt n'est pas levé (la clé de la case). */
  grabbed: string | null
  onGrabEnd: () => void
  onPath: (path: string[]) => void
  onDone: () => void
  onOpenWheel: () => void
  subjects: SubjectOption[]
  counts: Record<string, number>
  quickTags: TagDto[]
  /** Les catégories perso, dans l'ordre du panneau d'ajout. */
  tags: TagDto[]
  addQuickTag: (tag: TagDto) => void
}) {
  const { config } = useWheelConfig()
  const bubble = useBubbleSize()
  const ball = useBallStyle()
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [adding, setAdding] = useState(false)
  const [drag, setDrag] = useState<{ index: number; client: Offset; target: number } | null>(null)
  const [notice, setNotice] = useState<{ text: string; undo: WheelConfig | null } | null>(null)
  const [, redraw] = useState(0)
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> | null } | null>(null)
  const swallowClick = useRef(false)
  const ready = useRef(performance.now() + SETTLE_MS)

  useEffect(() => {
    const update = () => redraw((count) => count + 1)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), notice.undo ? 6000 : 2500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(
    () => () => {
      if (press.current?.timer) clearTimeout(press.current.timer)
    },
    [],
  )

  const arc = wheelStyle === 'arc' || wheelStyle === 'arc-glass'
  const onRight = place.side === 'left'
  const data = { subjects, quickTags, counts }
  const nodes = childrenAt(config, path) ?? []
  const auto = collectedSubjects({ config, subjects, quickTags }).get(path.at(-1) ?? '') ?? []
  const trail = wheelTrail(config, path).filter(Boolean)
  const first = path.length > 0 ? 1 : 0

  const nodeEntries = nodes.map((node, index): Entry => ({ kind: 'node', node, index }))
  const entries: Entry[] = [
    ...(first ? [{ kind: 'back' } as const] : []),
    ...(drag ? movedOrder(nodeEntries, drag.index, drag.target) : nodeEntries),
    ...auto.map((subject): Entry => ({ kind: 'auto', subject })),
    // Dans l'éventail et l'anneau, « OK » prend la place de « Fermer » : rien ne bouge.
    ...(arc ? [] : [{ kind: 'done' } as const]),
  ]
  const slots = slotsFor(wheelStyle, entries.length, place, bubble)

  const save = (next: WheelConfig, text?: string, undoable = false) => {
    if (text) setNotice({ text, undo: undoable ? config : null })
    else setNotice(null)
    saveWheelConfig(next)
  }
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
      if (grabbedIndex < 0 || (!drag && Math.hypot(client.x - x, client.y - y) < DRAG_START)) return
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
          setSheet({ kind: 'case', index })
        }, LONG_PRESS_MS),
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = press.current
      if (!start) return
      const client = { x: event.clientX, y: event.clientY }
      if (!drag && Math.hypot(client.x - start.x, client.y - start.y) < DRAG_START) return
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
      else setSheet({ kind: 'case', index })
    },
  })

  const face = (label: string, emoji: string, color: string, position: Offset, key: string) =>
    arc ? (
      <span className="wheel-edit-arc">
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
        <button type="button" className="wheel-edit-out" aria-label="Terminer" onClick={finish} />
        {slots.circle && (
          <WheelTitle
            key={path.join('/')}
            names={trail}
            center={slots.circle.center}
            radius={slots.circle.radius - slots.size / 2 - 46}
            angle={onRight ? Math.PI : 0}
            fontSize={30}
            rim
          />
        )}
        <div className={wheelStyle === 'glass' ? 'wheel-edit-items fan glass' : 'wheel-edit-items fan'}>
          {entries.map((entry, slot) => {
            const center = slots.centers[slot] ?? { x: 0, y: 0 }
            const position = slots.anchor
              ? { x: center.x - slots.anchor.x, y: center.y - slots.anchor.y }
              : { x: 0, y: 0 }
            const at = { left: center.x, top: center.y, '--i': slot }
            if (entry.kind === 'back' || entry.kind === 'done') {
              const back = entry.kind === 'back'
              return (
                <button
                  key={entry.kind}
                  type="button"
                  className="edit-item control"
                  style={{ ...at, '--item-color': '#5A5470' } as CSSProperties}
                  aria-label={back ? 'Retour' : 'Terminer'}
                  onClick={() => (back ? onPath(path.slice(0, -1)) : finish())}
                >
                  {face(back ? 'Retour' : 'OK', back ? '↩︎' : '✓', '#5A5470', position, entry.kind)}
                </button>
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
            const look = nodeLook(entry.node, data)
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
                    {face(look.label, look.emoji, look.color, position, nodeKey(entry.node))}
                  </button>
                  {!lifted && (
                    <button
                      type="button"
                      className="edit-remove"
                      style={badge(position)}
                      aria-label={`Retirer ${look.label}`}
                      onClick={() =>
                        save(removeAt(config, path, entry.index), `« ${look.label} » retiré de la roue`, true)
                      }
                    >
                      −
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className={arc ? 'wheel-edit-bar' : 'wheel-edit-bar is-centered'}>
          <button
            type="button"
            className="wheel-edit-tool"
            aria-label="Ajouter une bulle"
            onClick={() => setAdding(true)}
          >
            <PlusIcon size={26} />
          </button>
          <button
            type="button"
            className="wheel-edit-tool"
            aria-label="Ouvrir « Ma roue »"
            onClick={onOpenWheel}
          >
            <SlidersIcon size={24} />
          </button>
          <button type="button" className="wheel-edit-ok" onClick={finish}>
            OK
          </button>
        </div>
      </div>

      {adding && (
        <AddSheet
          title={trail.length > 0 ? `Ajouter dans « ${trail.at(-1)} »` : 'Ajouter à la roue'}
          tags={chips.tags}
          groups={chips.groups}
          others={chips.others}
          canAddFolder={canAddFolder(path)}
          onAdd={(chip) =>
            save(
              addNode(config, path, chip.make()),
              `« ${chip.look.label} » ${chip.elsewhere ? 'déplacé ici' : 'ajouté'}`,
              chip.elsewhere,
            )
          }
          onNewTag={() => setSheet({ kind: 'new-tag' })}
          onNewFolder={() => setSheet({ kind: 'new-folder' })}
          onClose={() => setAdding(false)}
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
        addQuickTag={addQuickTag}
        onNotice={(text) => setNotice({ text, undo: null })}
      />
      {notice && (
        <p className="wheel-notice wheel-toast wheel-edit-toast" role="status">
          {notice.text}
          {notice.undo && (
            <button
              type="button"
              className="wheel-undo"
              onClick={() => {
                if (notice.undo) saveWheelConfig(notice.undo)
                setNotice(null)
              }}
            >
              Annuler
            </button>
          )}
        </p>
      )}
    </>,
    document.body,
  )
}
