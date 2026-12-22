import { describe, expect, it } from 'vitest'
import { DRAIN_MS, HOLD_MS, LoveHold, rampPattern } from '../src/lib/loveHold'

describe('tenir la photo pour « Waouh » (retour du 22/12)', () => {
  it('le cœur se remplit pendant qu’on tient, et pas avant', () => {
    const hold = new LoveHold()
    expect(hold.levelAt(5000)).toBe(0)
    expect(hold.enter(5000)).toBe(HOLD_MS)
    expect(hold.levelAt(5000 + HOLD_MS / 2)).toBeCloseTo(0.5)
    expect(hold.levelAt(5000 + HOLD_MS * 3)).toBe(1)
  })

  it('sortir de la zone le vide : il faut tout recommencer', () => {
    const hold = new LoveHold()
    hold.enter(0)
    expect(hold.leave(HOLD_MS * 0.9)).toBeCloseTo(DRAIN_MS * 0.9)
    expect(hold.enter(HOLD_MS * 0.9 + DRAIN_MS)).toBe(HOLD_MS)
  })

  it('un aller-retour très bref ne fait perdre que ce qui a coulé', () => {
    const hold = new LoveHold()
    hold.enter(0)
    hold.leave(HOLD_MS / 2)
    expect(hold.enter(HOLD_MS / 2 + DRAIN_MS / 4)).toBeCloseTo(HOLD_MS * 0.75)
  })

  it('les vibrations se resserrent, et tiennent dans le temps à tenir', () => {
    const pattern = rampPattern(HOLD_MS)
    const gaps = pattern.filter((_, index) => index % 2 === 1)
    expect([...gaps].sort((a, b) => b - a)).toEqual(gaps)
    expect(pattern.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(HOLD_MS)
    expect(rampPattern(20).every((value) => value > 0)).toBe(true)
  })
})
