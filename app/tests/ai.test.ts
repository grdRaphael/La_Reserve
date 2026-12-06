import { describe, expect, it } from 'vitest'
import {
  CONFIDENT_MARGIN,
  DAILY_NEURON_BUDGET,
  decodeVector,
  encodeVector,
  isQuotaError,
  MIN_STAT_COUNT,
  neuronsFor,
  nextQuotaReset,
  scoreEmbedding,
  subjectQuery,
  utcDay,
} from '../server/ai'

const subjects = [
  { id: 'lion', vector: [1, 0, 0] },
  { id: 'girafe', vector: [0, 1, 0] },
  { id: 'hippopotame', vector: [0.7, 0.7, 0.1] },
]

describe('suggestions IA (ticket n°43)', () => {
  it('décrit les sujets connus en anglais et les autres par leur nom', () => {
    expect(subjectQuery({ id: 'guepard', label: 'Guépard' })).toBe(
      'task: search result | query: a photo of a cheetah with solid black spots',
    )
    expect(subjectQuery({ id: 'pingouin', label: 'Pingouin' })).toBe(
      'task: search result | query: a photo of Pingouin',
    )
  })

  it('garde un vecteur intact en base64', () => {
    const vector = [0.5, -1.25, 3, 0]
    expect([...decodeVector(encodeVector(vector))]).toEqual(vector)
  })

  it('reste très loin de l’offre gratuite pour toutes les photos', () => {
    // ~260 tokens par photo : les 4 700 photos d'un coup coûtent moins de 200 neurones.
    expect(neuronsFor(4_700 * 260)).toBeLessThan(200)
    expect(DAILY_NEURON_BUDGET).toBeLessThan(10_000)
  })

  it('reconnaît l’erreur « offre gratuite épuisée » de Workers AI', () => {
    expect(
      isQuotaError(new Error('3036: you have used up your daily free allocation of 10,000 neurons')),
    ).toBe(true)
    expect(isQuotaError(new Error('network down'))).toBe(false)
  })

  it('repart à minuit UTC', () => {
    const now = new Date('2026-12-07T23:30:00Z')
    expect(nextQuotaReset(now).toISOString()).toBe('2026-12-08T00:00:00.000Z')
    expect(utcDay(now)).toBe('2026-12-07')
  })

  it('classe les sujets sans correction tant qu’il y a trop peu de photos analysées', () => {
    const result = scoreEmbedding([1, 0.1, 0], subjects, new Map())
    expect(result.suggestions[0]?.tagId).toBe('lion')
    expect(result.confident).toBeNull()
  })

  it('retire la moyenne de chaque sujet : un sujet « aimant » ne gagne plus partout', () => {
    // Sans correction, l'hippopotame (proche de tout) passerait devant la girafe.
    const image = [0.45, 0.6, 0.2]
    expect(scoreEmbedding(image, subjects, new Map()).suggestions[0]?.tagId).toBe('hippopotame')
    const means = new Map([
      ['lion', { mean: 0.4, count: MIN_STAT_COUNT }],
      ['girafe', { mean: 0.4, count: MIN_STAT_COUNT }],
      ['hippopotame', { mean: 0.85, count: MIN_STAT_COUNT }],
    ])
    const result = scoreEmbedding(image, subjects, means)
    expect(result.suggestions[0]?.tagId).toBe('girafe')
    expect(result.confident).toBe('girafe')
    const total = result.suggestions.reduce((sum, entry) => sum + entry.score, 0)
    expect(total).toBeCloseTo(1, 2)
  })

  it('ne pose rien d’office quand deux sujets sont au coude à coude', () => {
    const close = [
      { id: 'lion', vector: [1, 0] },
      { id: 'leopard', vector: [1, CONFIDENT_MARGIN / 4] },
    ]
    const means = new Map([
      ['lion', { mean: 0, count: MIN_STAT_COUNT }],
      ['leopard', { mean: 0, count: MIN_STAT_COUNT }],
    ])
    expect(scoreEmbedding([1, 0.01], close, means).confident).toBeNull()
  })
})
