import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../shared/catalog'
import {
  CHEERS,
  type Draft,
  gesturesForDraft,
  newDraft,
  nextCheer,
  nextStep,
  previousStep,
  rejectGestures,
  stepsFor,
  toggleSubject,
} from '../src/lib/sortFlow'

describe('les étapes d’une photo', () => {
  it('passe de la catégorie au sujet, puis termine', () => {
    expect(nextStep('category', 'animals')).toBe('subject')
    expect(nextStep('subject', 'animals')).toBe('done')
    expect(previousStep('subject', 'animals')).toBe('category')
    expect(previousStep('category', 'animals')).toBeNull()
  })

  it('saute l’étape du sujet pour les catégories sans sujets', () => {
    expect(stepsFor('details')).toEqual(['category'])
    expect(stepsFor('other')).toEqual(['category'])
    expect(nextStep('category', 'details')).toBe('done')
    expect(stepsFor('landscapes')).toEqual(['category', 'subject'])
  })

  it('accepte plusieurs sujets, et un second tap retire le sujet', () => {
    let draft: Draft = { ...newDraft('p1'), category: 'animals' }
    draft = toggleSubject(draft, { id: 'lion', via: 'suggestion' })
    draft = toggleSubject(draft, { id: 'zebre', via: 'search' })
    expect(draft.subjects.map((s) => s.id)).toEqual(['lion', 'zebre'])
    draft = toggleSubject(draft, { id: 'lion', via: 'suggestion' })
    expect(draft.subjects.map((s) => s.id)).toEqual(['zebre'])
  })

  it('enregistre catégorie, sujets (avec leur origine) puis la fin de la photo', () => {
    const draft = {
      ...newDraft('p1'),
      category: 'animals' as const,
      subjects: [
        { id: 'lion', via: 'suggestion' as const },
        { id: 'zebre', via: 'search' as const },
      ],
    }
    expect(gesturesForDraft(draft)).toEqual([
      { type: 'photo.categorize', photoId: 'p1', category: 'animals' },
      { type: 'photo.tag', photoId: 'p1', tagId: 'lion', via: 'suggestion' },
      { type: 'photo.tag', photoId: 'p1', tagId: 'zebre', via: 'search' },
      { type: 'photo.complete', photoId: 'p1' },
    ])
  })

  it('écarter une photo ne lui donne ni catégorie ni sujet', () => {
    expect(rejectGestures('p1')).toEqual([{ type: 'photo.reject', photoId: 'p1' }])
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
