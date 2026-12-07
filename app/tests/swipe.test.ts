import { describe, expect, it } from 'vitest'
import { COMMIT_DISTANCE, decides, flightOf, LONG_DISTANCE, readSwipe } from '../src/lib/swipe'

describe('glissements de la photo (ticket n°30)', () => {
  it('une direction = une décision, une fois le seuil passé', () => {
    expect(readSwipe(-COMMIT_DISTANCE - 5, 10)).toMatchObject({ action: 'reject', committed: true })
    expect(readSwipe(COMMIT_DISTANCE + 5, -10)).toMatchObject({ action: 'keep', committed: true })
    expect(readSwipe(10, -COMMIT_DISTANCE - 5)).toMatchObject({ action: 'both', committed: true })
    expect(readSwipe(-10, COMMIT_DISTANCE + 5)).toMatchObject({ action: 'later', committed: true })
  })

  it('vers la droite, plus loin, devient un coup de cœur', () => {
    expect(readSwipe(LONG_DISTANCE + 1, 0).action).toBe('love')
    expect(readSwipe(LONG_DISTANCE - 1, 0).action).toBe('keep')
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

describe('vers le haut : Expo et Insta (retour du 03/12)', () => {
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
