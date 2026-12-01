import { describe, expect, it } from 'vitest'
import { photoContext } from '../src/lib/photoContext'

describe("ligne de contexte de l'écran de tri (ticket n°30)", () => {
  it('donne la date et le lieu, sans répéter la date du dossier', () => {
    expect(photoContext({ takenAt: '2024-10-15T07:42:00Z', folder: '2024/2024_10_15_EC Lions Zebra' })).toBe(
      '15 OCT. 2024 · EC Lions Zebra',
    )
  })

  it('se contente de ce qui est connu', () => {
    expect(photoContext({ takenAt: null, folder: '2025\\Blyde_River' })).toBe('Blyde River')
    expect(photoContext({ takenAt: '2025-02-03T10:00:00Z', folder: '2025/2025_02_03' })).toBe('3 FÉVR. 2025')
    expect(photoContext({ takenAt: 'pas une date', folder: '' })).toBe('')
  })
})
