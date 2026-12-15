import { describe, expect, it } from 'vitest'
import {
  dragFlight,
  FingerSpeed,
  type Flight,
  flightAt,
  flightFrames,
  flightOnTile,
  STILL,
  shouldClose,
  springAt,
  stiffness,
  swipeStep,
  tileCut,
} from '../src/lib/photoFlight'

const OPEN: Flight = { cx: 200, cy: 400, width: 400, crop: 0, shade: 1 }
const TILE = { left: 0, top: 600, width: 130, height: 130 }

describe('ressort', () => {
  it('part de la position et de la vitesse données, et finit au but sans le dépasser', () => {
    const omega = stiffness(0.4)
    expect(springAt(0, 100, 250, omega, 0)).toEqual({ value: 0, speed: 250 })
    let previous = 0
    for (let t = 0; t < 1; t += 0.01) {
      const { value } = springAt(0, 100, 0, omega, t)
      expect(value).toBeGreaterThanOrEqual(previous)
      expect(value).toBeLessThanOrEqual(100)
      previous = value
    }
    expect(previous).toBeCloseTo(100, 1)
  })

  it('rattrapé en plein vol puis relancé, il suit exactement le même chemin', () => {
    const omega = stiffness(0.4)
    const to = flightOnTile(TILE, 1.5)
    const middle = flightAt(OPEN, to, STILL, omega, 0.1)
    const direct = flightAt(OPEN, to, STILL, omega, 0.25).value
    const resumed = flightAt(middle.value, to, middle.speed, omega, 0.15).value
    expect(resumed.cy).toBeCloseTo(direct.cy, 6)
    expect(resumed.width).toBeCloseTo(direct.width, 6)
  })
})

describe('vol vers la miniature', () => {
  it('finit pile sur la miniature, en moins d’une seconde', () => {
    const to = flightOnTile(TILE, 1.5)
    const frames = flightFrames(OPEN, to, STILL, stiffness(0.36))
    expect(frames[0]).toEqual(OPEN)
    expect(frames.at(-1)).toEqual(to)
    expect(frames.length).toBeLessThan(60)
  })

  it('montre exactement le carré de la miniature, en paysage comme en portrait', () => {
    for (const ratio of [1.5, 2 / 3, 1]) {
      const { width } = flightOnTile(TILE, ratio)
      const cut = tileCut(TILE, ratio)
      expect(width * (1 - 2 * cut.x)).toBeCloseTo(130, 6)
      expect((width / ratio) * (1 - 2 * cut.y)).toBeCloseTo(130, 6)
    }
  })
})

describe('tirer la photo vers le bas', () => {
  const grab = { x: 120, y: 350 }

  it('ne bouge pas au moment où on la saisit', () => {
    expect(dragFlight(OPEN, grab, grab, 0, 800)).toEqual(OPEN)
  })

  it('le point touché reste sous le doigt pendant qu’elle rétrécit', () => {
    const finger = { x: 160, y: 560 }
    const now = dragFlight(OPEN, grab, finger, 0, 800)
    const scale = now.width / OPEN.width
    expect(scale).toBeLessThan(0.9)
    expect(now.cx + (grab.x - OPEN.cx) * scale).toBeCloseTo(finger.x, 6)
    expect(now.cy + (grab.y - OPEN.cy) * scale).toBeCloseTo(finger.y, 6)
    expect(now.shade).toBeLessThan(0.5)
  })

  it('vers le haut, elle résiste sans rétrécir ni éclaircir le fond', () => {
    const now = dragFlight(OPEN, grab, { x: 120, y: 150 }, 0, 800)
    expect(now.width).toBe(OPEN.width)
    expect(now.shade).toBe(1)
    expect(OPEN.cy - now.cy).toBeGreaterThan(20)
    expect(OPEN.cy - now.cy).toBeLessThan(70)
  })

  it('se ferme sur un petit coup vif ou un long geste, pas si on remonte', () => {
    expect(shouldClose(40, 900)).toBe(true)
    expect(shouldClose(180, 0)).toBe(true)
    expect(shouldClose(40, 0)).toBe(false)
    expect(shouldClose(300, -600)).toBe(false)
  })
})

describe('passer d’une photo à l’autre', () => {
  it('suit l’élan du doigt, ou la moitié de l’écran', () => {
    expect(swipeStep(-40, -400, 390)).toBe(1)
    expect(swipeStep(40, 400, 390)).toBe(-1)
    expect(swipeStep(-210, 0, 390)).toBe(1)
    expect(swipeStep(-120, 0, 390)).toBe(0)
  })

  it('compte un coup de doigt donné avant que la photo précédente soit arrivée', () => {
    expect(swipeStep(180, -500, 390)).toBe(1)
    expect(swipeStep(-180, 500, 390)).toBe(-1)
    // Déjà plus d'une photo de retard : on laisse l'écran la rattraper.
    expect(swipeStep(500, -500, 390)).toBe(0)
  })
})

describe('vitesse du doigt', () => {
  it('ne compte que les derniers instants', () => {
    const speed = new FingerSpeed()
    speed.start(0, 0, 0)
    for (let at = 10; at <= 200; at += 10) speed.add(0, at < 100 ? 0 : (at - 100) * 2, at)
    expect(speed.read(205).y).toBeGreaterThan(1700)
    expect(speed.read(400)).toEqual({ x: 0, y: 0 })
  })
})
