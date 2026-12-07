import type { Offset } from './wheel'

/** La place la plus proche du doigt parmi les places [from, to). */
export function nearestSlot(finger: Offset, positions: Offset[], from: number, to: number): number {
  let best = from
  let bestDistance = Number.POSITIVE_INFINITY
  for (let index = from; index < to; index += 1) {
    const point = positions[index]
    if (!point) continue
    const distance = Math.hypot(finger.x - point.x, finger.y - point.y)
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/** L'ordre affiché pendant qu'on glisse : la case `from` passe à la place `to`, les autres se poussent. */
export function movedOrder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(from, 1)
  if (moved !== undefined) next.splice(Math.max(0, Math.min(to, next.length)), 0, moved)
  return next
}
