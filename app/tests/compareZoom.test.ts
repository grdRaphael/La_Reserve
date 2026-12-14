import { describe, expect, it } from 'vitest'
import {
  clampZoom,
  containBox,
  fitLevel,
  MAX_ZOOM,
  NO_ZOOM,
  panZoom,
  pinchZoom,
  toggleZoom,
  zoomAt,
} from '../src/lib/compareZoom'

const size = { width: 300, height: 200 }

describe('zoom du comparateur', () => {
  it('garde la photo dans la zone, entre 1 et le zoom maximum', () => {
    expect(clampZoom({ scale: 0.5, x: 40, y: 40 }, size)).toEqual(NO_ZOOM)
    expect(clampZoom({ scale: 9, x: 0, y: 0 }, size).scale).toBe(MAX_ZOOM)
    // Zoom 2 : la photo fait 600 × 400, elle ne peut pas aller plus loin que -300 / -200.
    expect(clampZoom({ scale: 2, x: -900, y: 50 }, size)).toEqual({ scale: 2, x: -300, y: 0 })
  })

  it('zoome en gardant immobile le point touché', () => {
    const zoomed = zoomAt(NO_ZOOM, { x: 150, y: 100 }, 2, size)
    expect(zoomed).toEqual({ scale: 2, x: -150, y: -100 })
    // Le point de la photo sous le doigt reste le même : (150 - x) / scale = 150.
    expect((150 - zoomed.x) / zoomed.scale).toBe(150)
  })

  it('pince : écarter les doigts zoome, les déplacer fait glisser la photo', () => {
    const start = { zoom: NO_ZOOM, middle: { x: 100, y: 100 }, distance: 50 }
    expect(pinchZoom(start, { x: 100, y: 100 }, 100, size)).toEqual({ scale: 2, x: -100, y: -100 })
    // Même écart, les doigts glissent de 20 px vers la gauche : la photo suit.
    expect(pinchZoom(start, { x: 80, y: 100 }, 100, size)).toEqual({ scale: 2, x: -120, y: -100 })
  })

  it('double-tap : zoome sur le point, puis revient à la photo entière', () => {
    const zoomed = toggleZoom(NO_ZOOM, { x: 0, y: 0 }, size)
    expect(zoomed.scale).toBe(3)
    expect(zoomed).toMatchObject({ x: 0, y: 0 })
    expect(toggleZoom(zoomed, { x: 10, y: 10 }, size)).toEqual(NO_ZOOM)
  })
})

describe('Voir en grand', () => {
  it('agrandit une petite image pour qu’elle tienne dans l’écran', () => {
    // Une image d'internet de 800 px dans un écran de 400 × 800 : zoom 0,5, pas 1.
    expect(fitLevel({ x: 800, y: 600 }, { x: 400, y: 800 })).toBe(0.5)
    // Une image de 200 px est agrandie (zoom 2) au lieu de rester minuscule.
    expect(fitLevel({ x: 200, y: 100 }, { x: 400, y: 800 })).toBe(2)
    expect(fitLevel({ x: 0, y: 0 }, { x: 400, y: 800 })).toBe(1)
  })
})

describe('loupe plein écran', () => {
  // Un iPhone debout (400 × 800) et une photo 3:2 : 400 × 267, centrée en hauteur.
  const screen = { width: 400, height: 800 }
  const box = containBox(screen, 1.5)

  it('place la photo entière au milieu de l’écran', () => {
    expect(box.width).toBe(400)
    expect(box.height).toBeCloseTo(266.67, 1)
    expect(box.y).toBeCloseTo(266.67, 1)
  })

  it('reste centrée en hauteur tant qu’elle est plus petite que l’écran', () => {
    // Zoom 2 : 800 × 533, encore moins haute que l'écran → centrée en hauteur, libre en largeur.
    const zoomed = zoomAt(NO_ZOOM, { x: 200, y: 400 }, 2, screen, box)
    expect(zoomed.scale).toBe(2)
    expect(zoomed.x).toBe(-200)
    // Haut de la photo à l'écran : y + box.y × 2 = (800 − 533) / 2.
    expect(zoomed.y + box.y * 2).toBeCloseTo((800 - box.height * 2) / 2, 5)
  })

  it('suit le doigt sans laisser de bord noir', () => {
    const zoomed = zoomAt(NO_ZOOM, { x: 200, y: 400 }, 4, screen, box)
    // Trop à droite : la photo s'arrête au bord gauche de l'écran.
    expect(panZoom(zoomed, 5000, 0, screen, box).x).toBe(0)
    expect(panZoom(zoomed, -5000, 0, screen, box).x).toBe(400 - 400 * 4)
  })
})
