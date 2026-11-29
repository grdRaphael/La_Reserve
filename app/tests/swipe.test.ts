import { describe, expect, it } from 'vitest'
import { isRejectSwipe, REJECT_DISTANCE, swipeOffset } from '../src/lib/swipe'

describe('glisser vers le bas pour écarter (ticket n°24)', () => {
  it('écarte la photo après un glissement franc vers le bas', () => {
    expect(isRejectSwipe(10, REJECT_DISTANCE + 5)).toBe(true)
  })

  it('ignore un petit glissement, un glissement vers le haut ou un glissement de côté', () => {
    expect(isRejectSwipe(0, 40)).toBe(false)
    expect(isRejectSwipe(0, -200)).toBe(false)
    expect(isRejectSwipe(200, 150)).toBe(false)
    expect(swipeOffset(200, 150)).toBe(0)
  })
})
