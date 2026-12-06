import { describe, expect, it } from 'vitest'
import { defaultWheelConfig } from '../shared/wheelConfig'
import { childrenAt, insertAt, nodeKey } from '../src/lib/wheelEdit'
import { editorLayout, movedOrder, nearestSlot } from '../src/lib/wheelEditor'

describe('édition sur la roue (« Ma roue », 06/12)', () => {
  it('met les cases aux mêmes places que l’éventail du tri, Retour en premier', () => {
    const root = editorLayout(6, 0, false)
    expect(root.positions).toHaveLength(7)
    expect(root.first).toBe(0)
    const inside = editorLayout(5, 1, true)
    expect(inside.positions).toHaveLength(8)
    expect(inside.first).toBe(1)
  })

  it('trouve la place la plus proche du doigt, sans toucher à Retour ni à Fermer', () => {
    const { positions, first } = editorLayout(4, 0, true)
    const third = positions[3] ?? { x: 0, y: 0 }
    expect(nearestSlot({ x: third.x + 5, y: third.y - 4 }, positions, first, first + 4)).toBe(3)
    const back = positions[0] ?? { x: 0, y: 0 }
    expect(nearestSlot(back, positions, first, first + 4)).toBe(1)
  })

  it('pousse les voisines pendant qu’on glisse une case', () => {
    expect(movedOrder(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(movedOrder(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(movedOrder(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })

  it('pose une case glissée depuis le bac à la place visée', () => {
    const config = insertAt(defaultWheelConfig(), [], { type: 'tag', id: 'custom-golden' }, 1)
    expect(childrenAt(config, [])?.map(nodeKey).slice(0, 3)).toEqual([
      'folder:animals',
      'tag:custom-golden',
      'folder:landscapes',
    ])
  })
})
