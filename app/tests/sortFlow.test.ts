import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../shared/catalog'
import {
  CHEERS,
  categoryOf,
  cycleSharpness,
  type Draft,
  decide,
  gesturesForDraft,
  LOVE_LEVELS,
  newDraft,
  nextCheer,
  previewUsages,
  rejectGestures,
  SHARPNESS_LEVELS,
  toggleSubject,
  toggleUsage,
  usagesOf,
} from '../src/lib/sortFlow'

describe('le tri d’une photo', () => {
  it('déduit la catégorie du premier sujet, sauf si elle a été choisie', () => {
    const subjects = [
      { id: 'lion', category: 'animals' },
      { id: 'savane', category: 'landscapes' },
    ]
    const draft = toggleSubject(newDraft('p1'), { id: 'lion', via: 'suggestion' })
    expect(categoryOf(draft, subjects)).toBe('animals')
    expect(categoryOf({ ...draft, category: 'humans' }, subjects)).toBe('humans')
    expect(categoryOf(newDraft('p1'), subjects)).toBeNull()
  })

  it('une décision donne le coup de cœur et la netteté « Nette » par défaut', () => {
    const draft = newDraft('p1', { width: 6000, height: 4000 })
    expect(decide(draft, 'keep', 'animals')).toMatchObject({ category: 'animals', love: 3, sharpness: 3 })
    expect(decide(draft, 'bof', 'animals')?.love).toBe(2)
    expect(decide(draft, 'love', 'animals')?.love).toBe(4)
    expect(decide({ ...draft, sharpness: 1 }, 'keep', 'animals')?.sharpness).toBe(1)
  })

  it('sans sujet ni catégorie, la décision attend la catégorie', () => {
    expect(decide(newDraft('p1'), 'keep', null)).toBeNull()
  })

  it('« Expo » vaut un Waouh et met la photo dans l’Expo, même floue', () => {
    const decided = decide(
      { ...newDraft('p1', { width: 6000, height: 4000 }), sharpness: 1 },
      'expo',
      'animals',
    )
    expect(decided?.love).toBe(4)
    expect(usagesOf(decided as Draft).find((u) => u.usage === 'expo')).toEqual({
      usage: 'expo',
      enabled: true,
      forced: true,
    })
  })

  it('la puce de netteté tourne : Nette, Légèrement floue, Floue, Nette', () => {
    let draft = newDraft('p1')
    draft = cycleSharpness(draft)
    expect(draft.sharpness).toBe(2)
    draft = cycleSharpness(cycleSharpness(draft))
    expect(draft.sharpness).toBe(3)
  })

  it('avant la décision, les usages affichés sont ceux d’une photo gardée', () => {
    const draft = newDraft('p1', { width: 6000, height: 4000 })
    expect(
      previewUsages(draft)
        .filter((u) => u.enabled)
        .map((u) => u.usage),
    ).toEqual(['expo', 'insta', 'archive'])
    expect(previewUsages(cycleSharpness(draft)).find((u) => u.usage === 'expo')?.enabled).toBe(false)
  })

  it('accepte plusieurs sujets, et un second tap retire le sujet', () => {
    let draft: Draft = { ...newDraft('p1'), category: 'animals' }
    draft = toggleSubject(draft, { id: 'lion', via: 'suggestion' })
    draft = toggleSubject(draft, { id: 'zebre', via: 'search' })
    expect(draft.subjects.map((s) => s.id)).toEqual(['lion', 'zebre'])
    draft = toggleSubject(draft, { id: 'lion', via: 'suggestion' })
    expect(draft.subjects.map((s) => s.id)).toEqual(['zebre'])
  })

  it('enregistre catégorie, sujets (avec leur origine), appréciation puis la fin de la photo', () => {
    const draft: Draft = {
      ...newDraft('p1', { width: 6000, height: 4000 }),
      category: 'animals',
      subjects: [
        { id: 'lion', via: 'suggestion' },
        { id: 'zebre', via: 'search' },
      ],
      love: 4,
      sharpness: 2,
    }
    expect(gesturesForDraft(draft)).toEqual([
      { type: 'photo.categorize', photoId: 'p1', category: 'animals' },
      { type: 'photo.tag', photoId: 'p1', tagId: 'lion', via: 'suggestion' },
      { type: 'photo.tag', photoId: 'p1', tagId: 'zebre', via: 'search' },
      { type: 'photo.rate', photoId: 'p1', love: 4, sharpness: 2 },
      { type: 'photo.usage', photoId: 'p1', usage: 'expo', enabled: false, forced: false },
      { type: 'photo.usage', photoId: 'p1', usage: 'insta', enabled: true, forced: false },
      { type: 'photo.usage', photoId: 'p1', usage: 'archive', enabled: true, forced: false },
      { type: 'photo.complete', photoId: 'p1' },
    ])
  })

  it('un tap sur un usage l’inverse et le garde, même si l’appréciation change ensuite', () => {
    let draft: Draft = { ...newDraft('p1', { width: 6000, height: 4000 }), love: 2, sharpness: 3 }
    expect(usagesOf(draft).find((u) => u.usage === 'insta')?.enabled).toBe(false)
    draft = toggleUsage(draft, 'insta')
    expect(usagesOf(draft).find((u) => u.usage === 'insta')).toEqual({
      usage: 'insta',
      enabled: true,
      forced: true,
    })
    draft = { ...draft, love: 1 }
    expect(usagesOf(draft).find((u) => u.usage === 'insta')?.enabled).toBe(true)
  })

  it('propose 4 niveaux de coup de cœur et 3 de netteté, comme dans la base', () => {
    expect(LOVE_LEVELS.map((l) => l.value)).toEqual([4, 3, 2, 1])
    expect(SHARPNESS_LEVELS.map((l) => l.value)).toEqual([3, 2, 1])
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
  it('en propose une vingtaine, tous différents', () => {
    expect(CHEERS.length).toBeGreaterThanOrEqual(20)
    expect(new Set(CHEERS).size).toBe(CHEERS.length)
  })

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
