import { describe, expect, it } from 'vitest'
import { COMMIT_DISTANCE, LONG_DISTANCE, readSwipe } from '../src/lib/swipe'

describe('glissements de la photo (ticket n°30)', () => {
  it('une direction = une décision, une fois le seuil passé', () => {
    expect(readSwipe(-COMMIT_DISTANCE - 5, 10)).toMatchObject({ action: 'reject', committed: true })
    expect(readSwipe(COMMIT_DISTANCE + 5, -10)).toMatchObject({ action: 'keep', committed: true })
    expect(readSwipe(10, -COMMIT_DISTANCE - 5)).toMatchObject({ action: 'expo', committed: true })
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
    expect(readSwipe(60, -130).action).toBe('expo')
  })
})
