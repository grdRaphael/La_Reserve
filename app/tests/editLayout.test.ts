import { describe, expect, it } from 'vitest'
import { editSlots } from '../src/lib/editLayout'

const screen = { width: 393, height: 793, top: 66, bottom: 670 }
const bubble = { item: 66, arc: { max: 96, gap: 8 } }
const place = (side: 'left' | 'right') => ({
  side,
  thumb: { x: side === 'left' ? 300 : 90, y: 500 },
  box: { left: 0, top: 0, width: 393, height: 793 },
})

describe('modifier la roue : la place des bulles et de OK (retour du 07/12)', () => {
  for (const style of ['arc', 'fan', 'ring'] as const) {
    for (const side of ['left', 'right'] as const) {
      for (const count of [1, 4, 6, 9]) {
        it(`${style}, pouce à ${side === 'left' ? 'droite' : 'gauche'}, ${count} bulles : rien ne se chevauche`, () => {
          const slots = editSlots(style, count, 2, place(side), bubble, screen)
          expect(slots.centers).toHaveLength(count + 2)
          const okCenter = { x: slots.ok.left + slots.ok.cx, y: slots.ok.top + slots.ok.cy }
          slots.centers.forEach((point, index) => {
            const edge = slots.sizes[index] / 2
            expect(Math.hypot(point.x - okCenter.x, point.y - okCenter.y)).toBeGreaterThan(slots.ok.r + edge)
            const next = slots.centers[index + 1]
            if (next)
              expect(Math.hypot(point.x - next.x, point.y - next.y)).toBeGreaterThan(
                edge + slots.sizes[index + 1] / 2 - 2,
              )
          })
        })
      }
    }
  }

  it('grand arc : tout tient entre le titre et le tiroir, et OK est énorme', () => {
    for (const count of [6, 9]) {
      const slots = editSlots('arc', count, 2, place('left'), bubble, screen)
      expect(Math.max(...slots.centers.map(({ y }) => y)) + slots.size / 2).toBeLessThan(screen.bottom + 4)
      expect(Math.min(...slots.centers.map(({ y }) => y)) - 27).toBeGreaterThan(screen.top - 4)
      expect(slots.ok.width).toBeGreaterThan(90)
      expect(slots.ok.height).toBeGreaterThan(400)
      expect(slots.ok.left + slots.ok.width).toBeCloseTo(screen.width)
    }
  })
})
