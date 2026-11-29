import { describe, expect, it } from 'vitest'
import { fireworkColors, mixedColors } from '../src/lib/fireworks'

describe('couleurs du feu d’artifice (ticket n°26)', () => {
  it('prend la couleur du sujet, et le noir et blanc pour le zèbre', () => {
    expect(fireworkColors('lion', '#F2A93B')).toEqual(['#F2A93B'])
    expect(fireworkColors('zebre', '#F5F5F5')).toEqual(['#F5F5F5', '#1A1A1A'])
  })

  it('mélange les couleurs de plusieurs sujets, sans doublon', () => {
    expect(
      mixedColors([
        { id: 'lion', color: '#F2A93B' },
        { id: 'zebre', color: '#F5F5F5' },
        { id: 'lion', color: '#F2A93B' },
      ]),
    ).toEqual(['#F2A93B', '#F5F5F5', '#1A1A1A'])
  })
})
