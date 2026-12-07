import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CATEGORIES } from '../../shared/catalog'
import { CUSTOM_LABEL, type WheelConfig, type WheelNode } from '../../shared/wheelConfig'
import { createTag, updateTag } from '../lib/api'
import { rankQuickTags } from '../lib/quickTags'
import { normalize } from '../lib/subjectSuggestions'
import { capturePointer } from '../lib/swipe'
import { useSubjects } from '../lib/useSubjects'
import { resetWheelConfig, saveWheelConfig, useWheelConfig } from '../lib/useWheelConfig'
import {
  collectedSubjects,
  FAN_ITEM,
  fitAnchor,
  type Offset,
  shortLabel,
  WHEEL_MAX,
  wheelTrail,
} from '../lib/wheel'
import {
  addNode,
  allFolders,
  canAddFolder,
  canMoveTo,
  childrenAt,
  insertAt,
  moveTo,
  newFolderId,
  nodeKey,
  placementOf,
  removeAt,
  reorder,
  updateFolder,
} from '../lib/wheelEdit'
import { editorLayout, movedOrder, nearestSlot } from '../lib/wheelEditor'
import { Emoji } from '../ui/Emoji'
import { BubbleFace } from './sort/Fan'
import { AiModePicker } from './wheel/AiModePicker'
import { BottomSheet } from './wheel/BottomSheet'
import { CustomCaseForm, type CustomKind, DEFAULT_CUSTOM_EMOJI } from './wheel/CustomCaseForm'
import { FolderForm } from './wheel/FolderForm'
import { type NodeLook, nodeLook } from './wheel/nodeLook'
import { PhotoToolsPicker } from './wheel/PhotoToolsPicker'
import { WheelStylePicker } from './wheel/WheelStylePicker'

/** Marge pour une case et son nom courbé (comme fitAnchor). */
const MARGIN = FAN_ITEM / 2 + 22
/** Au-delà de ce déplacement (px), le doigt glisse une case au lieu de la toucher. */
const DRAG_START = 6
/**
 * Place du « − » sur le bord de la case, du côté du pouce : le nom courbé est de l'autre
 * côté, le badge ne le cache jamais (ni celui des voisines).
 */
function badgeAt(position: Offset): CSSProperties {
  const angle = Math.atan2(-position.y, -position.x)
  return { left: Math.cos(angle) * 30, top: Math.sin(angle) * 30 }
}

/** Appui long sur une case de la roue : ses options. */
const LONG_PRESS_MS = 450
/** Appui maintenu sur une pastille du bac avant de pouvoir la glisser (sinon, le bac défile). */
const CHIP_HOLD_MS = 260
/** Vitesse (px/ms) d'un lancer du bac : au-delà, il s'ouvre ou se replie, d'où qu'il soit. */
const FLICK_SPEED = 0.4
/** Sur téléphone, le bac est un panneau qu'on tire vers le haut (sur ordinateur, il est à droite). */
const SHEET_QUERY = '(max-width: 899px)'

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setMatches(list.matches)
    list.addEventListener('change', update)
    update()
    return () => list.removeEventListener('change', update)
  }, [query])
  return matches
}

type Chip = {
  key: string
  look: Pick<NodeLook, 'emoji' | 'label' | 'color'>
  /** La case à ajouter (créée au moment où on la pose). */
  make: () => WheelNode
  /** Déjà à cet endroit de la roue : on ne la rajoute pas. */
  here: boolean
  status: string
}

type Drag =
  | { source: 'node'; index: number; client: Offset; target: number; overTray: boolean }
  | { source: 'chip'; chip: Chip; client: Offset; target: number | null }

type Sheet =
  | { kind: 'case'; index: number }
  | { kind: 'edit'; index: number }
  | { kind: 'move'; index: number }
  | { kind: 'new-folder' }
  | { kind: 'new-tag' }
  | { kind: 'edit-tag'; id: string }
  | { kind: 'style' }
  | { kind: 'ai' }
  | { kind: 'photo' }

type TrayTab = 'tags' | 'subjects' | 'more'

/**
 * « Ma roue » (ticket n°30, retour du 06/12) : on règle la roue directement sur la roue,
 * comme le centre de contrôle de l'iPhone. Les cases frémissent ; on les glisse le long de
 * l'arc pour changer leur place, « − » les retire, toucher un dossier l'ouvre. En dessous,
 * le bac « À ajouter » (comme les réglages rapides d'Android) : toucher une pastille l'ajoute,
 * la maintenir puis la glisser la pose à la place voulue ; glisser une case dans le bac la
 * retire. La version liste d'avant reste à /roue/liste.
 */
export function WheelSettings({ onClose, onOpenList }: { onClose: () => void; onOpenList: () => void }) {
  const { config, custom, pending } = useWheelConfig()
  const { subjects, counts, quickTags, recentQuick, addQuickTag } = useSubjects()
  const [path, setPath] = useState<string[]>([])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [tab, setTab] = useState<TrayTab>('tags')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<{ text: string; undo: WheelConfig | null } | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  const editor = useRef<HTMLElement>(null)
  const top = useRef<HTMLElement>(null)
  /** La place du bac replié (sous la roue) : il s'y pose, et s'agrandit par-dessus la roue. */
  const slot = useRef<HTMLDivElement>(null)
  const sheetMode = useMediaQuery(SHEET_QUERY)
  const [expanded, setExpanded] = useState(false)
  /** Hauteur du bac pendant qu'on le tire (null : posé, replié ou agrandi). */
  const [pull, setPull] = useState<number | null>(null)
  const [sizes, setSizes] = useState({ collapsed: 200, full: 600 })
  const grab = useRef<{
    y: number
    height: number
    lastY: number
    lastT: number
    speed: number
    moved: boolean
  } | null>(null)
  const [width, setWidth] = useState(360)
  const press = useRef<{
    x: number
    y: number
    timer: ReturnType<typeof setTimeout> | null
    long: boolean
    armed: boolean
  } | null>(null)
  /** Le « clic » qui suit un glissement ou un appui long ne compte pas comme un toucher. */
  const swallowClick = useRef(false)

  useLayoutEffect(() => {
    const element = stage.current
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [])

  // Les deux hauteurs du bac : replié (la place sous la roue) et agrandi (jusque sous le titre).
  useLayoutEffect(() => {
    const measure = () => {
      const page = editor.current?.getBoundingClientRect()
      const title = top.current?.getBoundingClientRect()
      const collapsed = slot.current?.clientHeight ?? 200
      if (!page || !title) return
      setSizes({ collapsed, full: Math.max(collapsed, Math.round(page.bottom - title.bottom - 8)) })
    }
    const observer = new ResizeObserver(measure)
    for (const element of [editor.current, slot.current]) if (element) observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [])

  // Le message disparaît tout seul après quelques secondes.
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), notice.undo ? 6000 : 3000)
    return () => clearTimeout(timer)
  }, [notice])

  // Pastille du bac tenue puis glissée : la page ne doit pas défiler sous le doigt.
  useEffect(() => {
    const element = tray.current
    if (!element) return
    const block = (event: TouchEvent) => {
      if (press.current?.armed) event.preventDefault()
    }
    element.addEventListener('touchmove', block, { passive: false })
    return () => element.removeEventListener('touchmove', block)
  }, [])

  const ranked = useMemo(
    () => [...rankQuickTags(quickTags, [], recentQuick)].sort((a, b) => b.photoCount - a.photoCount),
    [quickTags, recentQuick],
  )
  const data = { subjects, quickTags, counts }
  const source = { config, subjects, quickTags: ranked }
  const found = childrenAt(config, path)
  // Dossier disparu (roue remise à zéro, dossier déplacé) : retour à la roue de départ.
  if (found === null && path.length > 0) setPath([])
  const nodes = found ?? []
  const auto = collectedSubjects(source).get(path.at(-1) ?? '') ?? []
  const hasBack = path.length > 0
  const trail = wheelTrail(config, path)

  const save = (next: WheelConfig, text?: string, undoable = false) => {
    if (undoable) setNotice({ text: text ?? '', undo: config })
    else setNotice(text ? { text, undo: null } : null)
    saveWheelConfig(next)
  }

  // ── Les cases affichées (pendant un glissement, les voisines se poussent) ───
  type Entry =
    | { kind: 'back' }
    | { kind: 'node'; node: WheelNode; index: number }
    | { kind: 'placeholder'; chip: Chip }
    | { kind: 'auto'; subjectId: string; look: NodeLook }
    | { kind: 'close' }
  let shown: Entry[] = nodes.map((node, index) => ({ kind: 'node', node, index }))
  if (drag?.source === 'node') shown = movedOrder(shown, drag.index, drag.target)
  if (drag?.source === 'chip' && drag.target !== null) {
    shown = [
      ...shown.slice(0, drag.target),
      { kind: 'placeholder', chip: drag.chip },
      ...shown.slice(drag.target),
    ]
  }
  const entries: Entry[] = [
    ...(hasBack ? [{ kind: 'back' } as const] : []),
    ...shown,
    ...auto.map(
      (subject): Entry => ({
        kind: 'auto',
        subjectId: subject.id,
        look: {
          emoji: subject.emoji ?? '🏷️',
          label: subject.label,
          color: subject.color ?? '#8D99AE',
          detail: '',
        },
      }),
    ),
    { kind: 'close' },
  ]
  const layout = editorLayout(shown.length, auto.length, hasBack)
  // Hauteur prévue pour une case de plus (celle qu'on glisse depuis le bac) : rien ne saute.
  const tallest = editorLayout(nodes.length + 1, auto.length, hasBack).positions
  const ys = tallest.map((point) => point.y)
  const height = Math.max(250, Math.ceil(Math.max(...ys) - Math.min(...ys) + 2 * MARGIN + 8))
  const anchor = fitAnchor({ x: width - 56, y: height - 44 }, tallest, { width, height })

  /** Le doigt (coordonnées de l'écran) par rapport au point de départ de l'éventail. */
  const fromAnchor = (client: Offset): Offset | null => {
    const box = stage.current?.getBoundingClientRect()
    if (!box) return null
    return { x: client.x - box.left - anchor.x, y: client.y - box.top - anchor.y }
  }
  const inside = (element: Element | null, client: Offset) => {
    const box = element?.getBoundingClientRect()
    return (
      !!box && client.x >= box.left && client.x <= box.right && client.y >= box.top && client.y <= box.bottom
    )
  }
  /** La place visée dans le dossier (0 = la première case), pour `count` cases. */
  const targetFor = (client: Offset, count: number): number => {
    const finger = fromAnchor(client)
    if (!finger) return 0
    const { positions, first } = editorLayout(count, auto.length, hasBack)
    return nearestSlot(finger, positions, first, first + count) - first
  }

  const clearPress = () => {
    if (press.current?.timer) clearTimeout(press.current.timer)
    press.current = null
  }

  // ── Une case de la roue : toucher, appui long, ou glisser ────────────────
  const nodeHandlers = (index: number) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      capturePointer(event)
      clearPress()
      press.current = {
        x: event.clientX,
        y: event.clientY,
        long: false,
        armed: false,
        timer: setTimeout(() => {
          if (!press.current) return
          press.current.long = true
          swallowClick.current = true
          setSheet({ kind: 'case', index })
        }, LONG_PRESS_MS),
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = press.current
      if (!start || start.long) return
      const client = { x: event.clientX, y: event.clientY }
      if (!drag && Math.hypot(client.x - start.x, client.y - start.y) < DRAG_START) return
      if (start.timer) clearTimeout(start.timer)
      start.timer = null
      setDrag({
        source: 'node',
        index,
        client,
        target: targetFor(client, nodes.length),
        overTray: inside(tray.current, client),
      })
    },
    onPointerUp: () => {
      const current = drag
      clearPress()
      if (current?.source !== 'node') return
      swallowClick.current = true
      setDrag(null)
      const label = nodeLook(nodes[current.index] ?? { type: 'search' }, data).label
      if (current.overTray)
        save(removeAt(config, path, current.index), `« ${label} » retiré de la roue`, true)
      else if (current.target !== current.index) save(reorder(config, path, current.index, current.target))
    },
    onPointerCancel: () => {
      clearPress()
      setDrag(null)
    },
  })

  const tapNode = (index: number) => {
    if (swallowClick.current) {
      swallowClick.current = false
      return
    }
    const node = nodes[index]
    if (node?.type === 'folder') setPath([...path, node.id])
    else setSheet({ kind: 'case', index })
  }

  // ── Une pastille du bac : toucher = ajouter, maintenir puis glisser = poser ──
  const chipHandlers = (chip: Chip) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (chip.here) return
      clearPress()
      const target = event.currentTarget
      const pointerId = event.pointerId
      press.current = {
        x: event.clientX,
        y: event.clientY,
        long: false,
        armed: false,
        timer: setTimeout(() => {
          if (!press.current) return
          press.current.armed = true
          swallowClick.current = true
          // Bac agrandi : il se replie pour montrer la roue où poser la case.
          setExpanded(false)
          capturePointer({ currentTarget: target, pointerId })
          const client = { x: press.current.x, y: press.current.y }
          setDrag({ source: 'chip', chip, client, target: null })
        }, CHIP_HOLD_MS),
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = press.current
      if (!start) return
      const client = { x: event.clientX, y: event.clientY }
      if (!start.armed) {
        // Le doigt bouge avant la fin de l'appui : c'est le bac qu'on fait défiler.
        if (Math.hypot(client.x - start.x, client.y - start.y) > 8) clearPress()
        return
      }
      setDrag({
        source: 'chip',
        chip,
        client,
        target: inside(stage.current, client) ? targetFor(client, nodes.length + 1) : null,
      })
    },
    onPointerUp: () => {
      const current = drag
      clearPress()
      if (current?.source !== 'chip') return
      setDrag(null)
      if (current.target !== null) {
        save(
          insertAt(config, path, current.chip.make(), current.target),
          `« ${current.chip.look.label} » ajouté`,
        )
      }
    },
    onPointerCancel: () => {
      clearPress()
      setDrag(null)
    },
    onClick: () => {
      if (swallowClick.current) {
        swallowClick.current = false
        return
      }
      if (!chip.here) save(addNode(config, path, chip.make()), `« ${chip.look.label} » ajouté`)
    },
  })

  // ── Le contenu du bac ─────────────────────────────────────────────────────
  const statusOf = (key: string, subjectId?: string): { here: boolean; status: string } => {
    const placed = placementOf(config, key)
    if (placed) {
      const isHere = placed.join('/') === path.join('/')
      return { here: isHere, status: isHere ? '✓' : (wheelTrail(config, placed).at(-1) ?? 'roue') }
    }
    if (subjectId && config.hidden.includes(subjectId)) return { here: false, status: 'retiré' }
    return { here: false, status: '' }
  }
  const tagChips: Chip[] = ranked.map((tag) => {
    const where = statusOf(`tag:${tag.id}`)
    return {
      key: `tag:${tag.id}`,
      look: { emoji: tag.emoji ?? '🏷️', label: tag.label, color: tag.color ?? '#8D99AE' },
      make: () => ({ type: 'tag', id: tag.id }),
      here: where.here,
      // Où elle est déjà, sinon combien de photos la portent (les plus utilisées en premier).
      status: where.status || (tag.photoCount > 0 ? `${tag.photoCount} 📷` : ''),
    }
  })
  const subjectGroups = CATEGORIES.map((category) => ({
    category,
    chips: subjects
      .filter((subject) => subject.category === category.id)
      .filter((subject) => normalize(subject.label).includes(normalize(query)))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(
        (subject): Chip => ({
          key: `subject:${subject.id}`,
          look: { emoji: subject.emoji ?? '🏷️', label: subject.label, color: subject.color ?? '#8D99AE' },
          make: () => ({ type: 'subject', id: subject.id }),
          ...statusOf(`subject:${subject.id}`, subject.id),
        }),
      ),
  })).filter((group) => group.chips.length > 0)
  const folders = allFolders(config)
  const moreChips: Chip[] = [
    ...CATEGORIES.filter((category) => !folders.some(({ folder }) => folder.category === category.id)).map(
      (category): Chip => ({
        key: `category:${category.id}`,
        look: { emoji: category.emoji, label: category.label, color: category.color },
        make: () => ({
          type: 'folder',
          id: newFolderId(config),
          label: category.label,
          emoji: category.emoji,
          color: category.color,
          category: category.id,
          children: [],
        }),
        here: !canAddFolder(path),
        status: 'catégorie',
      }),
    ),
    {
      key: 'tags',
      look: { emoji: '🏷️', label: CUSTOM_LABEL, color: '#9D7BD8' },
      make: () => ({ type: 'tags' }),
      ...statusOf('tags'),
    },
    {
      key: 'search',
      look: { emoji: '⌨️', label: 'Chercher', color: '#8D99AE' },
      make: () => ({ type: 'search' }),
      ...statusOf('search'),
    },
  ]

  // ── La poignée du bac : la tirer vers le haut l'agrandit (comme les panneaux d'iOS) ──
  const trayHeight = pull ?? (expanded ? sizes.full : sizes.collapsed)
  const grabHandlers = {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (!sheetMode) return
      capturePointer(event)
      const now = performance.now()
      grab.current = {
        y: event.clientY,
        height: trayHeight,
        lastY: event.clientY,
        lastT: now,
        speed: 0,
        moved: false,
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = grab.current
      if (!start) return
      const dy = event.clientY - start.y
      if (!start.moved && Math.abs(dy) < 5) return
      start.moved = true
      const now = performance.now()
      if (now > start.lastT) start.speed = (event.clientY - start.lastY) / (now - start.lastT)
      start.lastY = event.clientY
      start.lastT = now
      const wanted = start.height - dy
      // Au-delà des deux bords, le bac résiste (comme un élastique).
      const height =
        wanted > sizes.full
          ? sizes.full + (wanted - sizes.full) * 0.2
          : wanted < sizes.collapsed
            ? sizes.collapsed - (sizes.collapsed - wanted) * 0.3
            : wanted
      setPull(height)
    },
    onPointerUp: () => {
      const start = grab.current
      grab.current = null
      if (!start) return
      setPull(null)
      if (!start.moved) {
        setExpanded(!expanded)
        return
      }
      if (start.speed < -FLICK_SPEED) setExpanded(true)
      else if (start.speed > FLICK_SPEED) setExpanded(false)
      else setExpanded((pull ?? trayHeight) > (sizes.collapsed + sizes.full) / 2)
    },
    onPointerCancel: () => {
      grab.current = null
      setPull(null)
    },
  }

  const goUp = () => {
    setNotice(null)
    if (path.length > 0) setPath(path.slice(0, -1))
    else onClose()
  }
  const sheetNode = sheet && 'index' in sheet ? nodes[sheet.index] : undefined
  const total = nodes.length + auto.length
  const dragged = drag?.source === 'node' ? nodes[drag.index] : undefined

  const renderChip = (chip: Chip) => (
    <button
      key={chip.key}
      type="button"
      className={chip.here ? 'tray-chip here' : 'tray-chip'}
      style={{ '--tag-color': chip.look.color } as CSSProperties}
      disabled={chip.here}
      {...chipHandlers(chip)}
    >
      <span className="tray-chip-emoji" aria-hidden="true">
        <Emoji char={chip.look.emoji} />
      </span>
      {chip.look.label}
      {chip.status && <small>{chip.status}</small>}
    </button>
  )

  return (
    <main ref={editor} className={drag ? 'wheel-editor dragging' : 'wheel-editor'}>
      <header ref={top} className="wheel-editor-top">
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
        <button
          type="button"
          className="wheel-style-open"
          aria-label="Style"
          onClick={() => setSheet({ kind: 'style' })}
        >
          <Emoji char="🎨" /> <span className="wheel-style-label">Style</span>
        </button>
        <button
          type="button"
          className="wheel-style-open"
          aria-label="IA"
          onClick={() => setSheet({ kind: 'ai' })}
        >
          <Emoji char="✨" /> <span className="wheel-style-label">IA</span>
        </button>
        <button
          type="button"
          className="wheel-style-open"
          aria-label="Photo"
          onClick={() => setSheet({ kind: 'photo' })}
        >
          <Emoji char="📸" /> <span className="wheel-style-label">Photo</span>
        </button>
      </header>

      <div className="wheel-editor-main">
        <div ref={stage} className="wheel-stage" style={{ height }}>
          <span
            className="wheel-preview-thumb"
            style={{ left: anchor.x, top: anchor.y }}
            aria-hidden="true"
          />
          {entries.map((entry, slot) => {
            const position = layout.positions[slot] ?? { x: 0, y: 0 }
            const style = {
              left: anchor.x + position.x,
              top: anchor.y + position.y,
              '--item-color': '#5A5470',
              '--i': slot,
            } as CSSProperties
            if (entry.kind === 'back' || entry.kind === 'close') {
              const back = entry.kind === 'back'
              return (
                <button
                  key={entry.kind}
                  type="button"
                  className={back ? 'edit-item control' : 'edit-item control fixed'}
                  style={style}
                  onClick={back ? goUp : undefined}
                  aria-label={back ? 'Retour' : 'Fermer (toujours à la fin)'}
                  tabIndex={back ? 0 : -1}
                >
                  <BubbleFace
                    pathId={`edit-arc-${entry.kind}`}
                    position={position}
                    label={back ? 'Retour' : 'Fermer'}
                    emoji={back ? '↩︎' : '✕'}
                  />
                </button>
              )
            }
            if (entry.kind === 'placeholder') {
              return (
                <span
                  key="placeholder"
                  className="edit-item placeholder"
                  style={{ ...style, '--item-color': entry.chip.look.color } as CSSProperties}
                  aria-hidden="true"
                >
                  <span className="fan-bubble" />
                </span>
              )
            }
            if (entry.kind === 'auto') {
              return (
                <button
                  key={`auto-${entry.subjectId}`}
                  type="button"
                  className="edit-item auto"
                  style={{ ...style, '--item-color': entry.look.color } as CSSProperties}
                  onClick={() =>
                    save(
                      addNode(config, path, { type: 'subject', id: entry.subjectId }),
                      `« ${entry.look.label} » a maintenant sa place`,
                    )
                  }
                  aria-label={`${entry.look.label}, arrivé tout seul : le fixer`}
                >
                  <BubbleFace
                    pathId={`edit-arc-auto-${entry.subjectId}`}
                    position={position}
                    label={shortLabel(entry.look.label)}
                    emoji={entry.look.emoji}
                  />
                </button>
              )
            }
            const look = nodeLook(entry.node, data)
            const isDragged = drag?.source === 'node' && drag.index === entry.index
            const finger = isDragged ? fromAnchor(drag.client) : null
            const itemStyle = {
              ...style,
              '--item-color': look.color,
              ...(finger && { left: anchor.x + finger.x, top: anchor.y + finger.y }),
            } as CSSProperties
            const className = [
              'edit-item',
              isDragged && 'lifted',
              isDragged && drag.overTray && 'leaving',
              look.missing && 'missing',
              entry.node.type === 'folder' && 'folder',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <div key={nodeKey(entry.node)} className={className} style={itemStyle}>
                <button
                  type="button"
                  className="edit-bubble"
                  aria-label={entry.node.type === 'folder' ? `Ouvrir ${look.label}` : look.label}
                  onClick={() => tapNode(entry.index)}
                  {...nodeHandlers(entry.index)}
                >
                  <span className="edit-jiggle" style={{ animationDelay: `${(entry.index % 4) * -0.07}s` }}>
                    <BubbleFace
                      pathId={`edit-arc-${nodeKey(entry.node).replace(/[^a-z0-9]/gi, '-')}`}
                      position={finger ?? position}
                      label={shortLabel(look.label)}
                      emoji={look.emoji}
                    />
                  </span>
                </button>
                {!drag && (
                  <button
                    type="button"
                    className="edit-remove"
                    style={badgeAt(position)}
                    aria-label={`Retirer ${look.label}`}
                    onClick={() =>
                      save(removeAt(config, path, entry.index), `« ${look.label} » retiré de la roue`, true)
                    }
                  >
                    −
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <div className="wheel-editor-side">
          <p className="wheel-hint wheel-editor-hint">
            {drag?.source === 'node'
              ? 'Lâche à la nouvelle place, ou dans le bac pour retirer.'
              : 'Glisse pour déplacer · touche un dossier pour l’ouvrir · appui long : options'}
          </p>
          {notice && (
            <p className="wheel-notice wheel-toast" role="status">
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
          {total > WHEEL_MAX && (
            <p className="wheel-hint">
              {total} cases : au tri, la roue en montrera {WHEEL_MAX - 1} et « Plus… » pour la suite.
            </p>
          )}

          <div ref={slot} className="wheel-tray-slot" />
          <section
            ref={tray}
            className={[
              'wheel-tray',
              drag?.source === 'node' && 'drop',
              drag?.source === 'node' && drag.overTray && 'hot',
              sheetMode && 'sheet',
              sheetMode && expanded && 'expanded',
              pull !== null && 'pulling',
            ]
              .filter(Boolean)
              .join(' ')}
            style={sheetMode ? ({ '--tray-h': `${trayHeight}px` } as CSSProperties) : undefined}
          >
            {drag?.source === 'node' ? (
              <p className="wheel-tray-drop">
                <Emoji char="🗑" /> Glisser ici pour retirer «{' '}
                {nodeLook(dragged ?? { type: 'search' }, data).label} »
              </p>
            ) : (
              <>
                <header className="wheel-tray-top">
                  <button
                    type="button"
                    className="wheel-tray-grab"
                    aria-expanded={expanded}
                    aria-label={expanded ? 'Réduire le bac' : 'Agrandir le bac'}
                    {...grabHandlers}
                  >
                    <span className="wheel-tray-pill" aria-hidden="true" />
                    <h2>À ajouter</h2>
                  </button>
                  <div className="wheel-tabs" role="tablist">
                    {(
                      [
                        ['tags', CUSTOM_LABEL],
                        ['subjects', 'Sujets'],
                        ['more', 'Dossiers'],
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
                </header>
                <p className="wheel-tray-hint">
                  Touche pour ajouter à la fin · maintiens puis glisse pour choisir la place
                </p>
                <div className="wheel-tray-body">
                  {tab === 'tags' && (
                    <div className="tray-chips">
                      {tagChips.map(renderChip)}
                      <button
                        type="button"
                        className="tray-chip create"
                        onClick={() => setSheet({ kind: 'new-tag' })}
                      >
                        ＋ Nouvelle catégorie
                      </button>
                    </div>
                  )}
                  {tab === 'subjects' && (
                    <>
                      <input
                        className="wheel-search"
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onFocus={() => setExpanded(true)}
                        placeholder="Chercher un sujet"
                        aria-label="Chercher un sujet"
                      />
                      {subjectGroups.map((group) => (
                        <div key={group.category.id}>
                          <h3 className="tray-group">
                            <Emoji char={group.category.emoji} /> {group.category.label}
                          </h3>
                          <div className="tray-chips">{group.chips.map(renderChip)}</div>
                        </div>
                      ))}
                    </>
                  )}
                  {tab === 'more' && (
                    <div className="tray-chips">
                      <button
                        type="button"
                        className="tray-chip create"
                        disabled={!canAddFolder(path)}
                        onClick={() => setSheet({ kind: 'new-folder' })}
                      >
                        <Emoji char="📁" /> Nouveau dossier
                      </button>
                      {moreChips.map(renderChip)}
                    </div>
                  )}
                </div>
                <footer className="wheel-tray-links">
                  <button
                    type="button"
                    className="sort-link"
                    disabled={!custom}
                    onClick={() => {
                      if (window.confirm('Revenir à la roue de départ ? Tes réglages seront perdus.')) {
                        void resetWheelConfig()
                        setPath([])
                        setNotice({ text: 'Roue de départ remise.', undo: null })
                      }
                    }}
                  >
                    Roue de départ
                  </button>
                  <button type="button" className="sort-link" onClick={onOpenList}>
                    Ancienne version (liste)
                  </button>
                </footer>
              </>
            )}
          </section>
        </div>
      </div>

      {drag?.source === 'chip' && (
        <span
          className="tray-ghost"
          style={
            { left: drag.client.x, top: drag.client.y, '--item-color': drag.chip.look.color } as CSSProperties
          }
          aria-hidden="true"
        >
          <span className="fan-bubble">
            <Emoji char={drag.chip.look.emoji} className="fan-emoji" />
          </span>
        </span>
      )}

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

      {sheet?.kind === 'style' && (
        <BottomSheet title="Style de roue" onClose={() => setSheet(null)}>
          <WheelStylePicker
            onPicked={(label) => {
              setSheet(null)
              setNotice({ text: `Style « ${label} » choisi : essaie-le au tri.`, undo: null })
            }}
          />
        </BottomSheet>
      )}

      {sheet?.kind === 'ai' && (
        <BottomSheet title="Suggestions par IA" onClose={() => setSheet(null)}>
          <AiModePicker
            onPicked={(label) => {
              setSheet(null)
              setNotice({ text: `IA : « ${label} ». Essaie-la au tri.`, undo: null })
            }}
          />
        </BottomSheet>
      )}

      {sheet?.kind === 'photo' && (
        <BottomSheet title="Réglages de la photo" onClose={() => setSheet(null)}>
          <PhotoToolsPicker />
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
                    setNotice({ text: `« ${saved.label} » modifiée`, undo: null })
                    setSheet(null)
                  } catch {
                    window.alert('Impossible d’enregistrer (nom déjà pris, ou pas de connexion).')
                  }
                }}
              />
            </BottomSheet>
          )
        })()}
    </main>
  )
}
