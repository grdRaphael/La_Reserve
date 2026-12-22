import { describe, expect, it } from 'vitest'
import {
  COMMIT_DISTANCE,
  decides,
  flightOf,
  inLoveZone,
  LONG_DISTANCE,
  notched,
  reachFrom,
  readSwipe,
} from '../src/lib/swipe'

describe('glissements de la photo (ticket n°30)', () => {
  it('une direction = une décision, une fois le seuil passé', () => {
    expect(readSwipe(-COMMIT_DISTANCE - 5, 10)).toMatchObject({ action: 'reject', committed: true })
    expect(readSwipe(COMMIT_DISTANCE + 5, -10)).toMatchObject({ action: 'keep', committed: true })
    expect(readSwipe(10, -COMMIT_DISTANCE - 5)).toMatchObject({ action: 'both', committed: true })
    expect(readSwipe(-10, COMMIT_DISTANCE + 5)).toMatchObject({ action: 'later', committed: true })
  })

  it('vers la droite, aussi loin qu’on aille, un geste lâché garde la photo (retour du 22/12)', () => {
    for (const dx of [COMMIT_DISTANCE, LONG_DISTANCE, LONG_DISTANCE * 3])
      expect(readSwipe(dx, 0)).toMatchObject({ action: 'keep', committed: true })
  })

  it("annonce l'action avant le seuil, sans décider", () => {
    expect(readSwipe(-50, 0)).toEqual({ action: 'reject', progress: 0.5, committed: false })
  })

  it('un doigt qui ne bouge pas ne glisse pas', () => {
    expect(readSwipe(3, -4)).toEqual({ action: null, progress: 0, committed: false })
  })

  it("suit l'axe dominant d'un glissement en diagonale", () => {
    expect(readSwipe(140, 90).action).toBe('keep')
    expect(readSwipe(140, 60).action).toBe('keep')
  })
})

describe('« Waouh » à portée de pouce sur tous les écrans (retour du 16/12)', () => {
  const screens = [320, 375, 390, 393, 402, 428, 440]

  it('reste dans l’écran, même quand le pouce part des deux tiers de la photo', () => {
    for (const width of screens.filter((w) => w >= 375))
      for (const share of [0.1, 0.3, 0.5, 0.6, 0.65]) {
        const start = width * share
        expect(start + reachFrom(start, width).love).toBeLessThan(width - 10)
      }
  })

  it('demande moins de chemin qu’avant sur un téléphone, et autant sur un ordinateur', () => {
    for (const width of screens) expect(reachFrom(40, width).love).toBeLessThan(LONG_DISTANCE)
    expect(reachFrom(200, 1440)).toEqual({ keep: COMMIT_DISTANCE, love: LONG_DISTANCE })
  })

  it('laisse toujours une vraie zone pour « garder »', () => {
    for (const width of screens)
      for (let start = 0; start <= width; start += 10) {
        const { keep, love } = reachFrom(start, width)
        expect(love - keep).toBeGreaterThanOrEqual(40)
        expect(readSwipe(keep + 1, 0, { keep, love })).toMatchObject({ action: 'keep', committed: true })
      }
  })

  it('la zone de « Waouh » ne tremble pas, mais on peut en ressortir', () => {
    const reach = reachFrom(100, 390)
    expect(inLoveZone(reach.love - 8, 0, reach, true)).toBe(true)
    expect(inLoveZone(reach.love - 8, 0, reach, false)).toBe(false)
    expect(inLoveZone(reach.love - 30, 0, reach, true)).toBe(false)
  })

  it('seulement vers la droite : ni vers le haut, ni vers le bas, ni à gauche', () => {
    const reach = reachFrom(100, 390)
    expect(inLoveZone(reach.love + 5, -30, reach, false)).toBe(true)
    expect(inLoveZone(reach.love + 5, -300, reach, false)).toBe(false)
    expect(inLoveZone(reach.love + 5, 300, reach, true)).toBe(false)
    expect(inLoveZone(-reach.love - 50, 0, reach, false)).toBe(false)
  })

  it('la photo accroche au cran sans jamais reculer', () => {
    const reach = reachFrom(100, 390)
    expect(notched(reach.love - 1, reach)).toBe(reach.love - 1)
    expect(notched(reach.love + 40, reach)).toBe(reach.love + 10)
  })
})

describe('vers le haut : Expo et Insta (retour du 03/12)', () => {
  it('« Waouh » vers le haut : toute la famille du haut, même en biais ; les autres ne changent pas', () => {
    const read = (dx: number, dy: number) => readSwipe(dx, dy, undefined, 'love')
    for (const dx of [-70, 0, 70]) expect(read(dx, -120)).toMatchObject({ action: 'love', committed: true })
    expect(read(0, -50)).toMatchObject({ action: 'love', committed: false })
    expect(read(150, -60).action).toBe('keep')
    expect(read(-150, -60).action).toBe('reject')
    expect(read(0, 130).action).toBe('later')
  })

  it('tout droit = les deux, penché à gauche = Insta, penché à droite = Expo', () => {
    expect(readSwipe(0, -130).action).toBe('both')
    expect(readSwipe(-70, -120).action).toBe('insta')
    expect(readSwipe(70, -120).action).toBe('expo')
  })

  it('trop penché, ce n’est plus vers le haut', () => {
    expect(readSwipe(-150, -60).action).toBe('reject')
    expect(readSwipe(150, -60).action).toBe('keep')
  })
})

describe('la vitesse du doigt (revue du 07/12)', () => {
  const at = (x: number, y: number, vx: number, vy: number) =>
    decides(readSwipe(x, y), { x, y }, { x: vx, y: vy })

  it('une pichenette décide sans aller jusqu’au seuil', () => {
    expect(at(-50, 4, -0.9, 0)).toBe(true)
    expect(at(6, -50, 0, -0.9)).toBe(true)
  })

  it('un petit geste lent, ou un frôlement vif, ne décide rien', () => {
    expect(at(-50, 4, -0.2, 0)).toBe(false)
    expect(at(-15, 0, -2, 0)).toBe(false)
  })

  it('un doigt qui revient vite annule, un doigt qui s’arrête décide', () => {
    expect(at(140, 0, -0.9, 0)).toBe(false)
    expect(at(140, 0, 0, 0)).toBe(true)
  })

  const screen = { width: 390, height: 844 }

  it('la photo part dans la direction du doigt, et sort de l’écran', () => {
    const away = flightOf('keep', screen, { offset: { x: 120, y: -20 }, velocity: { x: 1, y: -0.5 } })
    expect(away.x).toBe(546)
    expect(away.y).toBeCloseTo(-20 - 426 / 2)
    expect(flightOf('reject', screen, { offset: { x: -120, y: 0 }, velocity: { x: 0, y: 0 } }).x).toBe(-546)
  })

  it('elle part de la vitesse du doigt : lancée vite, elle sort plus vite', () => {
    const slow = flightOf('keep', screen, { offset: { x: 120, y: 0 }, velocity: { x: 0, y: 0 } })
    const fast = flightOf('keep', screen, { offset: { x: 120, y: 0 }, velocity: { x: 4, y: 0 } })
    expect(slow).toMatchObject({ ms: 200, ease: 'cubic-bezier(0.35, 0.000, 0.7, 0.500)' })
    expect(fast).toMatchObject({ ms: 140, ease: 'cubic-bezier(0.35, 0.350, 0.7, 0.700)' })
  })

  it('au clavier, elle part de l’arrêt', () => {
    expect(flightOf('later', screen)).toEqual({ x: 0, y: 844, ms: 200, ease: 'ease-in' })
  })
})
