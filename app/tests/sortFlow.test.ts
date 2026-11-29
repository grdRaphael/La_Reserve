import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../shared/catalog'
import { CHEERS, gesturesFor, nextCheer } from '../src/lib/sortFlow'

describe('étape 1 : la catégorie', () => {
  it('enregistre la catégorie puis termine la photo (en attendant les étapes 2 et 3)', () => {
    expect(gesturesFor('p1', { kind: 'category', category: 'animals' })).toEqual([
      { type: 'photo.categorize', photoId: 'p1', category: 'animals' },
      { type: 'photo.complete', photoId: 'p1' },
    ])
  })

  it('écarter une photo ne lui donne pas de catégorie', () => {
    expect(gesturesFor('p1', { kind: 'reject' })).toEqual([{ type: 'photo.reject', photoId: 'p1' }])
  })

  it('propose 4 à 6 catégories, chacune avec un emoji et une couleur', () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(4)
    expect(CATEGORIES.length).toBeLessThanOrEqual(6)
    for (const category of CATEGORIES) {
      expect(category.emoji).not.toBe('')
      expect(category.color).toMatch(/^#[0-9A-F]{6}$/i)
    }
  })
})

describe('mots d’encouragement', () => {
  it('ne répète jamais deux fois le même mot à la suite', () => {
    let previous: string | null = null
    for (let i = 0; i < 200; i++) {
      const cheer = nextCheer(previous)
      expect(cheer).not.toBe(previous)
      expect(CHEERS).toContain(cheer)
      previous = cheer
    }
  })
})
