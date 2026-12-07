import { describe, expect, it } from 'vitest'
import {
  countPhoto,
  goalsFor,
  isActive,
  isFinished,
  SESSION_IDLE_MS,
  startSession,
  topSubjects,
  uncountPhoto,
} from '../src/lib/session'

const kept = (subjectIds: string[], love: number | null = 3) => ({ rejected: false, love, subjectIds })
const rejected = { rejected: true, love: null, subjectIds: [] }

describe('sessions courtes (ticket n°29)', () => {
  it('compte les photos et s’arrête à l’objectif', () => {
    let session = startSession(3, 40, 0)
    session = countPhoto(session, kept(['lion'], 4), 1)
    session = countPhoto(session, rejected, 2)
    expect(isFinished(session)).toBe(false)
    session = countPhoto(session, kept(['lion', 'zebre']), 3)
    expect(isFinished(session)).toBe(true)
    expect(session).toMatchObject({ done: 3, rejected: 1, waouh: 1, subjects: { lion: 2, zebre: 1 } })
    expect(topSubjects(session)).toEqual([
      ['lion', 2],
      ['zebre', 1],
    ])
  })

  it('une partie sans limite ne se termine jamais', () => {
    let session = startSession(null, 0, 0)
    for (let i = 0; i < 500; i++) session = countPhoto(session, kept([]), i)
    expect(isFinished(session)).toBe(false)
  })

  it('une photo annulée ne compte plus', () => {
    let session = countPhoto(startSession(20, 0, 0), kept(['lion'], 4), 1)
    session = uncountPhoto(session, kept(['lion'], 4), 2)
    expect(session).toMatchObject({ done: 0, waouh: 0, subjects: {} })
  })

  it('propose une nouvelle partie après une longue pause ou une partie finie', () => {
    const session = countPhoto(startSession(20, 0, 0), kept([]), 1000)
    expect(isActive(session, 1000 + SESSION_IDLE_MS - 1)).toBe(true)
    expect(isActive(session, 1000 + SESSION_IDLE_MS)).toBe(false)
    expect(isActive(null)).toBe(false)
    let done = startSession(1, 0, 0)
    done = countPhoto(done, kept([]), 1)
    expect(isActive(done, 2)).toBe(false)
  })
})

describe('choix du début de partie (revue du 07/12)', () => {
  it('ne propose que des nombres possibles avec ce qu’il reste', () => {
    expect(goalsFor(4700)).toEqual([10, 20, 50, null])
    expect(goalsFor(33)).toEqual([10, 20, null])
    expect(goalsFor(10)).toEqual([null])
    expect(goalsFor(1)).toEqual([null])
  })

  it('propose tout tant qu’on ne sait pas combien il reste', () => {
    expect(goalsFor(0)).toEqual([10, 20, 50, null])
  })
})
