/**
 * Les mouvements de la visionneuse (retour du 15/12 : « arriver au niveau de fluidité de
 * l'application Photos de l'iPhone »). Que du calcul : où est la photo, à quelle taille et
 * combien elle est rognée, à chaque instant. Un ressort part toujours de l'endroit où la photo
 * se trouve et de la vitesse du doigt : on peut donc la rattraper en plein vol.
 */

/** L'état de la photo à l'écran, en pixels. */
export type Flight = {
  /** Le centre de la photo entière (même rognée). */
  cx: number
  cy: number
  /** Largeur de la photo entière ; la hauteur suit ses proportions. */
  width: number
  /** 0 : photo entière ; 1 : rognée comme sa miniature carrée. */
  crop: number
  /** Opacité du fond noir. */
  shade: number
}

export type Point = { x: number; y: number }
export type Box = { left: number; top: number; width: number; height: number }

const KEYS = ['cx', 'cy', 'width', 'crop', 'shade'] as const
export const STILL: Flight = { cx: 0, cy: 0, width: 0, crop: 0, shade: 0 }

/** Raideur d'un ressort qui atteint son but en `response` secondes environ (réglage d'Apple). */
export function stiffness(response: number): number {
  return (2 * Math.PI) / response
}

/** Ressort sans rebond, après `t` secondes. Vitesses en unités par seconde. */
export function springAt(from: number, to: number, speed: number, omega: number, t: number) {
  const gap = from - to
  const push = speed + omega * gap
  const fade = Math.exp(-omega * t)
  return { value: to + (gap + push * t) * fade, speed: (speed - omega * push * t) * fade }
}

export function flightAt(from: Flight, to: Flight, speed: Flight, omega: number, t: number) {
  const value = { ...STILL }
  const left = { ...STILL }
  for (const key of KEYS) {
    const at = springAt(from[key], to[key], speed[key], omega, t)
    value[key] = at.value
    left[key] = at.speed
  }
  value.crop = clamp(value.crop, 0, 1)
  value.shade = clamp(value.shade, 0, 1)
  return { value, speed: left }
}

/** Écart invisible à l'œil, pour chaque grandeur : le mouvement peut s'arrêter là. */
const CLOSE_ENOUGH: Flight = { cx: 0.5, cy: 0.5, width: 0.8, crop: 0.004, shade: 0.01 }
const STEP = 1 / 60
const LONGEST = 1.2

/** Les positions successives d'un vol, une par image, jusqu'à l'arrivée exacte. */
export function flightFrames(from: Flight, to: Flight, speed: Flight, omega: number): Flight[] {
  const frames = [from]
  for (let t = STEP; t < LONGEST; t += STEP) {
    const { value } = flightAt(from, to, speed, omega, t)
    if (KEYS.every((key) => Math.abs(value[key] - to[key]) < CLOSE_ENOUGH[key])) break
    frames.push(value)
  }
  frames.push(to)
  return frames
}

/** Durée d'un vol, en millisecondes. */
export function framesDuration(count: number): number {
  return (count - 1) * STEP * 1000
}

/** La photo posée exactement sur sa miniature, qui la montre rognée et centrée (« cover »). */
export function flightOnTile(tile: Box, ratio: number): Flight {
  return {
    cx: tile.left + tile.width / 2,
    cy: tile.top + tile.height / 2,
    width: Math.max(tile.width, tile.height * ratio),
    crop: 1,
    shade: 0,
  }
}

/** La part de la photo cachée de chaque côté quand elle est dans sa miniature (0 à 0,5). */
export function tileCut(tile: Box, ratio: number): Point {
  const width = Math.max(tile.width, tile.height * ratio)
  return { x: (1 - tile.width / width) / 2, y: (1 - tile.height / (width / ratio)) / 2 }
}

/** Plus on tire la photo vers le bas, plus elle rétrécit, de moins en moins vite. */
function dragScale(pull: number, screen: number): number {
  return 1 - 0.5 * (1 - Math.exp(-Math.max(0, pull) / (screen * 0.55)))
}

function dragShade(pull: number, screen: number): number {
  return 1 - clamp(pull / (screen * 0.42), 0, 1)
}

/** Vers le haut, il n'y a rien : la photo résiste comme un élastique. */
function resist(pull: number, screen: number): number {
  return pull >= 0 ? pull : -(-pull * screen * 0.3) / (screen + 0.3 * -pull)
}

/** Ce que devient la photo saisie en `grab` quand le doigt est en `finger` : il ne la lâche pas. */
export function dragFlight(
  start: Flight,
  grab: Point,
  finger: Point,
  startPull: number,
  screen: number,
): Flight {
  const pull = startPull + finger.y - grab.y
  const scale = dragScale(pull, screen) / dragScale(startPull, screen)
  const y = grab.y + resist(pull, screen) - resist(startPull, screen)
  return {
    cx: finger.x - (grab.x - start.cx) * scale,
    cy: y - (grab.y - start.cy) * scale,
    width: start.width * scale,
    crop: start.crop,
    shade: clamp(start.shade + dragShade(pull, screen) - dragShade(startPull, screen), 0, 1),
  }
}

/** Au lâcher : on regarde où l'élan emmène la photo, pas seulement où elle est. `speed` en px/s. */
export function shouldClose(pull: number, speed: number): boolean {
  return speed > -80 && pull + speed * 0.2 > 110
}

/** Vitesse minimale d'un petit coup de doigt pour changer de photo, en px/s. */
const FLICK = 160

/**
 * Au lâcher d'un glissement horizontal : 1 = suivante, −1 = précédente, 0 = on reste.
 * `shift` : où en est l'écran par rapport à la photo visée (positif : elle n'est pas encore
 * arrivée). Chaque coup de doigt compte, même donné avant la fin du mouvement précédent ;
 * PhotoSwipe les perdait (12 gestes rapides, 3 photos). Au plus deux photos d'avance.
 */
export function swipeStep(shift: number, speed: number, width: number): -1 | 0 | 1 {
  if (Math.abs(speed) > FLICK) {
    const step = speed < 0 ? 1 : -1
    return shift * step > width ? 0 : step
  }
  if (Math.abs(shift) <= width / 2) return 0
  return shift < 0 ? 1 : -1
}

/** La vitesse du doigt, sur ses derniers instants seulement. */
export class FingerSpeed {
  private points: { x: number; y: number; at: number }[] = []

  start(x: number, y: number, at: number) {
    this.points = [{ x, y, at }]
  }

  add(x: number, y: number, at: number) {
    this.points.push({ x, y, at })
    while (this.points.length > 2 && at - (this.points[0]?.at ?? at) > 90) this.points.shift()
  }

  /** En px/s ; nulle si le doigt s'est arrêté avant de se lever. */
  read(now: number): Point {
    const first = this.points[0]
    const last = this.points.at(-1)
    if (!first || !last || now - last.at > 70 || last.at - first.at < 8) return { x: 0, y: 0 }
    const seconds = (last.at - first.at) / 1000
    return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds }
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
