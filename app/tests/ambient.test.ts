import { describe, expect, it } from 'vitest'
import { ambientCss, ambientFromPixels, DEFAULT_AMBIENT } from '../src/lib/ambient'

/** Une « photo » faite de bandes de couleurs unies, chacune sur une part des pixels. */
function photo(bands: { rgb: [number, number, number]; share: number }[], pixels = 576): number[] {
  const data: number[] = []
  for (const band of bands) {
    const count = Math.round(band.share * pixels)
    for (let i = 0; i < count; i += 1) data.push(...band.rgb, 255)
  }
  return data
}

const SKY: [number, number, number] = [96, 160, 225]
const GRASS: [number, number, number] = [96, 150, 60]
const SAVANNA: [number, number, number] = [200, 160, 80]
const PURPLE: [number, number, number] = [130, 70, 190]
const GREY: [number, number, number] = [128, 128, 128]

describe('fond adaptatif (ticket n°30)', () => {
  it('donne un violet à une photo de ciel et de verdure, comme dans la référence', () => {
    expect(
      ambientFromPixels(
        photo([
          { rgb: SKY, share: 0.5 },
          { rgb: GRASS, share: 0.5 },
        ]),
      ).hue,
    ).toBe(262)
  })

  it('donne aussi un violet à une photo de savane', () => {
    expect(
      ambientFromPixels(
        photo([
          { rgb: SAVANNA, share: 0.7 },
          { rgb: SKY, share: 0.3 },
        ]),
      ).hue,
    ).toBe(262)
  })

  it("s'éloigne du violet quand la photo est elle-même violette", () => {
    const { hue } = ambientFromPixels(photo([{ rgb: PURPLE, share: 1 }]))
    expect([262, 238, 290]).not.toContain(hue)
  })

  it('garde le fond par défaut pour une photo sans couleur', () => {
    expect(ambientFromPixels(photo([{ rgb: GREY, share: 1 }])).hue).toBe(DEFAULT_AMBIENT.hue)
    expect(ambientFromPixels([])).toEqual(DEFAULT_AMBIENT)
  })

  it('assombrit le fond derrière une photo claire, et l’éclaircit derrière une photo sombre', () => {
    const bright = ambientFromPixels(photo([{ rgb: [240, 235, 225], share: 1 }]))
    const dark = ambientFromPixels(photo([{ rgb: [20, 20, 25], share: 1 }]))
    expect(bright.lightness).toBeLessThan(dark.lightness)
    expect(ambientCss(bright)).toMatch(/^hsl\(\d+ \d+% \d+%\)$/)
  })
})

describe('couleur du bas de l’écran (app sur l’écran d’accueil, retour du 04/12)', () => {
  it('reprend la teinte du fond, en plus sombre', async () => {
    const { ambientEdgeCss } = await import('../src/lib/ambient')
    expect(ambientEdgeCss({ hue: 262, saturation: 45, lightness: 38 })).toBe('hsl(262 45% 22%)')
  })
})
