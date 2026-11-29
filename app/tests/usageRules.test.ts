import { describe, expect, it } from 'vitest'
import { printable, resolveUsages, suggestUsages } from '../shared/usageRules'

const canon = { width: 6000, height: 4000 } // Canon EOS R50

describe('règles des usages (ticket n°4)', () => {
  it('Waouh et nette : Expo, Insta et Archive', () => {
    expect(suggestUsages({ love: 4, sharpness: 3, ...canon })).toEqual({
      expo: true,
      insta: true,
      archive: true,
    })
  })

  it('belle mais légèrement floue : pas d’Expo, mais Insta', () => {
    expect(suggestUsages({ love: 3, sharpness: 2, ...canon })).toEqual({
      expo: false,
      insta: true,
      archive: true,
    })
  })

  it('floue : ni Expo ni Insta', () => {
    expect(suggestUsages({ love: 4, sharpness: 1, ...canon })).toMatchObject({ expo: false, insta: false })
  })

  it('bof : seulement l’archive ; nulle : rien', () => {
    expect(suggestUsages({ love: 2, sharpness: 3, ...canon })).toEqual({
      expo: false,
      insta: false,
      archive: true,
    })
    expect(suggestUsages({ love: 1, sharpness: 3, ...canon })).toEqual({
      expo: false,
      insta: false,
      archive: false,
    })
  })

  it('trop petite pour un A3 à 300 dpi : pas d’Expo', () => {
    expect(printable(6000, 4000)).toBe(true)
    expect(printable(4000, 6000)).toBe(true) // photo verticale
    expect(printable(3000, 2000)).toBe(false)
    expect(suggestUsages({ love: 4, sharpness: 3, width: 3000, height: 2000 }).expo).toBe(false)
  })

  it('un usage choisi à la main l’emporte sur les règles, et le dit', () => {
    const suggested = suggestUsages({ love: 2, sharpness: 2, ...canon })
    expect(resolveUsages(suggested, { insta: true })).toEqual([
      { usage: 'expo', enabled: false, forced: false },
      { usage: 'insta', enabled: true, forced: true },
      { usage: 'archive', enabled: true, forced: false },
    ])
  })
})
