import { describe, expect, it } from 'vitest'
import { homeCards, progressText } from '../src/lib/home'

describe('accueil (revue du 07/12)', () => {
  const ids = (subjects: [string, number][]) =>
    homeCards({ subjects: subjects.map(([tagId, count]) => ({ tagId, count, level: 0 })) }).map(
      ({ id }) => id,
    )

  it('montre ses trois sujets les plus photographiés, complétés par ceux de départ', () => {
    expect(homeCards(null).map(({ id }) => id)).toEqual(['lion', 'zebre', 'elephant'])
    expect(ids([['girafe', 3]])).toEqual(['girafe', 'lion', 'zebre'])
    expect(
      ids([
        ['lion', 2],
        ['ciel', 40],
        ['girafe', 12],
        ['zebre', 1],
      ]),
    ).toEqual(['ciel', 'girafe', 'lion'])
  })

  it('ignore les sujets sans photo ou créés dans l’app', () => {
    expect(
      ids([
        ['girafe', 0],
        ['custom-pont', 90],
      ]),
    ).toEqual(['lion', 'zebre', 'elephant'])
  })

  it('dit où en est le tri', () => {
    const text = (total: number, toSort: number) => progressText({ total, toSort }).replace(/\s/g, ' ')
    expect(text(4700, 4388)).toBe('312 photos triées sur 4 700')
    expect(text(4700, 4699)).toBe('1 photo triée sur 4 700')
    expect(text(4700, 4700)).toBe("4 700 photos t'attendent")
    expect(text(1, 1)).toBe("1 photo t'attend")
    expect(text(4700, 0)).toBe('Tout est trié, bravo !')
    expect(text(0, 0)).toBe("Aucune photo pour l'instant")
  })
})
