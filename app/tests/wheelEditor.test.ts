import { describe, expect, it } from 'vitest'
import { movedOrder, nearestSlot } from '../src/lib/wheelEditor'

describe('déplacer une bulle de la roue (06/12)', () => {
  it('trouve la place la plus proche du doigt, sans toucher à Retour', () => {
    const positions = [0, 60, 120, 180].map((y) => ({ x: 0, y }))
    expect(nearestSlot({ x: 5, y: 176 }, positions, 1, 4)).toBe(3)
    expect(nearestSlot({ x: 0, y: 0 }, positions, 1, 4)).toBe(1)
  })

  it('pousse les voisines pendant qu’on glisse une case', () => {
    expect(movedOrder(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(movedOrder(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(movedOrder(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })
})
