import { describe, expect, it } from 'vitest'
import { FLUENT_3D, fluentCandidates } from '../src/lib/fluentEmoji'
import { FAN_ITEM } from '../src/lib/wheel'
import { isWheelStyle, ringLayout, WHEEL_STYLES } from '../src/lib/wheelStyles'

describe('les styles de roue (retour du 06/12)', () => {
  it('garde les trois styles maison, dont l’éventail actuel', () => {
    expect(WHEEL_STYLES.map((style) => style.id)).toEqual(['fan', 'glass', 'ring'])
    // Un ancien choix (Pie Menu, ray-menu) n'est plus reconnu : on revient à l'éventail.
    expect(isWheelStyle('pie')).toBe(false)
    expect(isWheelStyle('ray-bubbles')).toBe(false)
    expect(isWheelStyle('carré')).toBe(false)
  })

  it('l’anneau met la première case en haut et fait tout le tour sans chevauchement', () => {
    const positions = ringLayout(8)
    expect(positions[0].x).toBe(0)
    expect(positions[0].y).toBeLessThan(0)
    expect(positions[2].x).toBeGreaterThan(0)
    for (let i = 0; i < positions.length; i += 1) {
      const a = positions[i]
      const b = positions[(i + 1) % positions.length]
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(FAN_ITEM)
    }
    expect(ringLayout(0)).toEqual([])
  })

  it('l’anneau grandit quand il y a beaucoup de cases', () => {
    const small = Math.hypot(ringLayout(4)[0].x, ringLayout(4)[0].y)
    const big = Math.hypot(ringLayout(14)[0].x, ringLayout(14)[0].y)
    expect(big).toBeGreaterThan(small)
  })
})

describe('les icônes Fluent 3D (retour du 06/12)', () => {
  it('nomme le fichier par les points de code', () => {
    expect(fluentCandidates('🦁')[0]).toBe(`${FLUENT_3D}1f981.webp`)
  })

  it('essaie avec et sans le sélecteur emoji (FE0F)', () => {
    expect(fluentCandidates('🏷')).toEqual([`${FLUENT_3D}1f3f7.webp`, `${FLUENT_3D}1f3f7-fe0f.webp`])
    expect(fluentCandidates('🏷️')).toEqual([`${FLUENT_3D}1f3f7-fe0f.webp`, `${FLUENT_3D}1f3f7.webp`])
  })

  it('ne propose rien pour un texte vide', () => {
    expect(fluentCandidates('  ')).toEqual([])
  })
})
