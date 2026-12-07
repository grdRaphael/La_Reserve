import { arcLayout } from './arcLayout'
import { bubbleDiameter, type FanSide, fanLayout, fitAnchor, fitItem, type Offset } from './wheel'
import { ringLayout, type WheelStyleId } from './wheelStyles'

/** D'où vient la roue ouverte. */
export type WheelPlace = {
  side: FanSide
  thumb: Offset
  box: { left: number; top: number; width: number; height: number }
}

/** La bulle OK : un rond (parfois coupé par le bord de l'écran) dans son cadre visible. */
export type OkShape = {
  left: number
  top: number
  width: number
  height: number
  /** Le centre du rond, dans le cadre, et son rayon. */
  cx: number
  cy: number
  r: number
}

export type EditSlots = {
  centers: Offset[]
  /** Le diamètre de chaque bulle. */
  sizes: number[]
  /** Le diamètre d'une bulle ordinaire. */
  size: number
  /** La place d'une bulle dans l'éventail. */
  item: number
  /** Le départ de l'éventail ou de l'anneau. */
  anchor: Offset | null
  ok: OkShape
}

type Bubble = { item: number; arc: { max: number; gap: number } }
type Screen = { width: number; height: number; top: number; bottom: number }

/** Combien l'arc bombe vers le milieu : un peu plus qu'au tri, pour loger la grosse bulle OK. */
const BULGE = 112
/** Les bulles « + » et réglages, au bout du grand arc, sont un peu plus petites. */
const TOOL_SIZE = 54
const MIN_SIZE = 44
/** Aux bouts de l'arc, une bulle penchée dépasse un peu. */
const END_PAD = 10
/** Entre les bulles et OK : la tranche du bouton et un peu d'air. */
const OK_GAP = 24
const OK_MIN = 38
const OK_MAX = 84

/**
 * La place des bulles quand on modifie la roue (retour du 07/12) : les mêmes qu'au tri, plus
 * `tools` bulles au bout (« + » et réglages), entre le titre et le tiroir. Au centre, la
 * grosse bulle OK suit la forme de la roue ; le bord de l'écran peut la couper.
 */
export function editSlots(
  style: WheelStyleId,
  count: number,
  tools: number,
  place: WheelPlace,
  bubble: Bubble,
  screen: Screen,
): EditSlots {
  if (style === 'arc' || style === 'arc-glass') return arcSlots(count, tools, place.side, bubble.arc, screen)
  const box = { ...place.box, height: Math.min(place.box.height, screen.bottom - place.box.top) }
  const layout = (item: number) =>
    style === 'ring' ? ringLayout(count + tools, item) : fanLayout(count + tools, place.side, item)
  return around(layout, place, box, bubble, count + tools)
}

/** Les mêmes bulles là où elles étaient au tri, juste avant : elles glissent de là à leur place. */
export function sortSlots(
  style: WheelStyleId,
  count: number,
  tools: number,
  place: WheelPlace,
  bubble: Bubble,
  screen: Screen,
): EditSlots {
  const target = editSlots(style, count, tools, place, bubble, screen)
  if (style === 'arc' || style === 'arc-glass') {
    const { centers, size } = arcLayout(count, place.side, screen, bubble.arc)
    const end = centers.at(-1) ?? { x: 0, y: 0 }
    return {
      ...target,
      size,
      centers: [...centers, ...Array.from({ length: tools }, () => end)],
      sizes: target.sizes.map((value, index) => (index < count ? size : value)),
    }
  }
  // Au tri, l'éventail finit par « Fermer ».
  const layout = (item: number) =>
    style === 'ring' ? ringLayout(count + 1, item) : fanLayout(count + 1, place.side, item)
  const before = around(layout, place, place.box, bubble, count + 1)
  const end = before.centers[count] ?? { x: 0, y: 0 }
  return {
    ...before,
    centers: [...before.centers.slice(0, count), ...Array.from({ length: tools }, () => end)],
    sizes: Array.from({ length: count + tools }, () => before.size),
    ok: target.ok,
  }
}

function around(
  layout: (item: number) => Offset[],
  { thumb }: WheelPlace,
  box: WheelPlace['box'],
  bubble: Bubble,
  count: number,
): EditSlots {
  const item = fitItem(bubble.item, layout, box)
  const positions = layout(item)
  const inBox = fitAnchor(thumb, positions, box, item)
  const anchor = { x: box.left + inBox.x, y: box.top + inBox.y }
  const size = bubbleDiameter(item)
  const free = Math.min(...positions.map(({ x, y }) => Math.hypot(x, y))) - size / 2 - OK_GAP
  const r = Math.round(Math.max(OK_MIN, Math.min(OK_MAX, free)))
  return {
    centers: positions.map((point) => ({ x: anchor.x + point.x, y: anchor.y + point.y })),
    sizes: Array.from({ length: count }, () => size),
    size,
    item,
    anchor,
    ok: { left: anchor.x - r, top: anchor.y - r, width: 2 * r, height: 2 * r, cx: r, cy: r, r },
  }
}

function arcSlots(
  count: number,
  tools: number,
  side: FanSide,
  { max, gap }: Bubble['arc'],
  screen: Screen,
): EditSlots {
  const onRight = side === 'left'
  const half = (screen.bottom - screen.top) / 2 - END_PAD
  const middle = (screen.top + screen.bottom) / 2
  const radius = (half * half + BULGE * BULGE) / (2 * BULGE)
  const arcLength = 2 * radius * Math.asin(Math.min(1, half / radius))
  const gaps = Math.max(1, count + tools - 1)
  const room = arcLength - tools * TOOL_SIZE
  const size = Math.round(Math.max(MIN_SIZE, Math.min(max, (room - gaps * gap) / Math.max(1, count))))
  const tool = Math.min(TOOL_SIZE, size)
  const space = Math.min(gap, (arcLength - tools * tool - count * size) / gaps)
  const sizes = Array.from({ length: count + tools }, (_, index) => (index < count ? size : tool))
  const total = sizes.reduce((sum, value) => sum + value + space, -space)

  const apexX = size / 2 + 14 + BULGE
  const center = { x: onRight ? screen.width - apexX + radius : apexX - radius, y: middle }
  // Du bas (près du pouce) vers le haut.
  let along = total / 2
  const centers = sizes.map((value) => {
    const angle = (along - value / 2) / radius
    along -= value + space
    const x = center.x + (onRight ? -1 : 1) * Math.cos(angle) * radius
    return { x: Math.round(x), y: Math.round(middle + Math.sin(angle) * radius) }
  })

  // OK : un rond qui a le même centre que l'arc, jusqu'au bord de l'écran.
  const r = radius - size / 2 - OK_GAP
  const outside = onRight ? center.x - screen.width : -center.x
  const width = r - outside
  const tall = Math.sqrt(Math.max(0, r * r - outside * outside))
  const ok = {
    left: onRight ? screen.width - width : 0,
    top: middle - tall,
    width,
    height: 2 * tall,
    cx: onRight ? r : width - r,
    cy: tall,
    r,
  }
  return { centers, sizes, size, item: size, anchor: null, ok }
}
