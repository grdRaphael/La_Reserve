import { describe, expect, it } from 'vitest'
import { SHORTCUT_HELP, sortCommand } from '../src/lib/shortcuts'

describe('raccourcis clavier du tri (ticket n°31)', () => {
  it('décide avec les flèches, Entrée et les lettres', () => {
    expect(sortCommand({ key: 'ArrowRight' })).toEqual({ type: 'swipe', action: 'keep' })
    expect(sortCommand({ key: 'Enter' })).toEqual({ type: 'swipe', action: 'keep' })
    expect(sortCommand({ key: 'ArrowLeft' })).toEqual({ type: 'swipe', action: 'reject' })
    expect(sortCommand({ key: 'ArrowUp' })).toEqual({ type: 'swipe', action: 'both' })
    expect(sortCommand({ key: 'ArrowDown' })).toEqual({ type: 'swipe', action: 'later' })
    expect(sortCommand({ key: 'C' })).toEqual({ type: 'swipe', action: 'love' })
    expect(sortCommand({ key: 'w' })).toEqual({ type: 'swipe', action: 'love' })
    expect(sortCommand({ key: 'e' })).toEqual({ type: 'swipe', action: 'expo' })
  })

  it('joue les cartes avec les chiffres', () => {
    expect(sortCommand({ key: '1' })).toEqual({ type: 'card', index: 0 })
    expect(sortCommand({ key: '9' })).toEqual({ type: 'card', index: 8 })
    expect(sortCommand({ key: '0' })).toBeNull()
  })

  it('marche sur un clavier français (AZERTY)', () => {
    // La touche 1 sans Maj donne « & » : on lit la touche physique.
    expect(sortCommand({ key: '&', code: 'Digit1' })).toEqual({ type: 'card', index: 0 })
    expect(sortCommand({ key: 'é', code: 'Digit2' })).toEqual({ type: 'card', index: 1 })
    // [ et ] : Alt + Maj + ( sur Mac, AltGr (Ctrl + Alt) + 5 sous Windows.
    expect(sortCommand({ key: '[', altKey: true })).toEqual({ type: 'dial', direction: -1 })
    expect(sortCommand({ key: ']', ctrlKey: true, altKey: true })).toEqual({ type: 'dial', direction: 1 })
  })

  it('annule avec Cmd ou Ctrl + Z, et ignore les autres combinaisons', () => {
    expect(sortCommand({ key: 'z', metaKey: true })).toEqual({ type: 'undo' })
    expect(sortCommand({ key: 'Z', ctrlKey: true })).toEqual({ type: 'undo' })
    // Cmd + C copie, Ctrl + E… : le navigateur garde ses raccourcis.
    expect(sortCommand({ key: 'c', metaKey: true })).toBeNull()
    expect(sortCommand({ key: 'e', altKey: true })).toBeNull()
  })

  it('ouvre l’aide, la recherche, l’éventail, la bague et le zoom', () => {
    expect(sortCommand({ key: '?' })).toEqual({ type: 'help' })
    expect(sortCommand({ key: '/' })).toEqual({ type: 'search' })
    expect(sortCommand({ key: 't' })).toEqual({ type: 'wheel' })
    expect(sortCommand({ key: '[' })).toEqual({ type: 'dial', direction: -1 })
    expect(sortCommand({ key: ']' })).toEqual({ type: 'dial', direction: 1 })
    expect(sortCommand({ key: 'Tab' })).toEqual({ type: 'tool' })
    expect(sortCommand({ key: ' ' })).toEqual({ type: 'zoom' })
    expect(sortCommand({ key: 'Escape' })).toEqual({ type: 'close' })
    expect(sortCommand({ key: 'x' })).toBeNull()
  })

  it('l’aide ne parle que de touches qui marchent', () => {
    const named: Record<string, string> = {
      '→': 'ArrowRight',
      '←': 'ArrowLeft',
      '↑': 'ArrowUp',
      '↓': 'ArrowDown',
    }
    named.Entrée = 'Enter'
    named['⌫'] = 'Backspace'
    named.Espace = ' '
    named.Échap = 'Escape'
    const skipped = new Set(['…', '⌘', 'Z'])
    for (const group of SHORTCUT_HELP)
      for (const item of group.items)
        for (const key of item.keys) {
          if (skipped.has(key)) continue
          expect(sortCommand({ key: named[key] ?? key }), key).not.toBeNull()
        }
  })
})
