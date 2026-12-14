import { describe, expect, it } from 'vitest'
import { burstMarks } from '../src/lib/burstMarks'

describe('repère de rafale sur la carte', () => {
  it('dit laquelle est la meilleure et la place de chaque gardée', () => {
    expect(
      burstMarks([
        { id: 'a', best: true },
        { id: 'b', best: false },
        { id: 'c', best: false },
      ]),
    ).toEqual({
      a: { label: '⭐ La meilleure · 1 sur 3', best: true },
      b: { label: 'Gardée · 2 sur 3', best: false },
      c: { label: 'Gardée · 3 sur 3', best: false },
    })
  })

  it('une seule photo gardée : pas de « 1 sur 1 »', () => {
    expect(burstMarks([{ id: 'a', best: true }])).toEqual({
      a: { label: '⭐ La meilleure de la rafale', best: true },
    })
    expect(burstMarks([{ id: 'a', best: false }])).toEqual({
      a: { label: 'Gardée de la rafale', best: false },
    })
  })
})
