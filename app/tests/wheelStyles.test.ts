import { describe, expect, it } from 'vitest'
import { ARC_MAX_SIZE, arcLayout, magnify, nearestArcItem } from '../src/lib/arcLayout'
import { FLUENT_3D, fluentCandidates } from '../src/lib/fluentEmoji'
import { FAN_ITEM } from '../src/lib/wheel'
import { isWheelStyle, ringLayout, WHEEL_STYLES } from '../src/lib/wheelStyles'

describe('les styles de roue (retour du 06/12)', () => {
  it('propose les styles maison, dont l’éventail actuel et le grand arc', () => {
    expect(WHEEL_STYLES.map((style) => style.id)).toEqual([
      'fan',
      'glass',
      'ring',
      'arc',
      'arc-glass',
      'option',
    ])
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

describe('le grand arc (retour du 06/12)', () => {
  const phone = { width: 375, height: 812 }

  it('couvre presque toute la hauteur, avec de grandes cases', () => {
    const layout = arcLayout(8, 'left', phone)
    const ys = layout.centers.map((center) => center.y)
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(phone.height * 0.6)
    expect(layout.size).toBeGreaterThanOrEqual(64)
    expect(layout.size).toBeLessThanOrEqual(ARC_MAX_SIZE)
  })

  it('met la première case en bas, et les cases ne se touchent pas', () => {
    const { centers, size } = arcLayout(8, 'left', phone)
    expect(centers[0].y).toBeGreaterThan(centers[7].y)
    for (let i = 1; i < centers.length; i += 1) {
      const gap = Math.hypot(centers[i].x - centers[i - 1].x, centers[i].y - centers[i - 1].y)
      expect(gap).toBeGreaterThanOrEqual(size)
    }
  })

  it('se colle au bord du côté du pouce et reste dans l’écran', () => {
    const right = arcLayout(6, 'left', phone)
    const left = arcLayout(6, 'right', phone)
    for (const center of right.centers) {
      expect(center.x).toBeGreaterThan(phone.width / 2)
      expect(center.x + right.size / 2).toBeLessThanOrEqual(phone.width)
    }
    for (const center of left.centers) {
      expect(center.x).toBeLessThan(phone.width / 2)
      expect(center.x - left.size / 2).toBeGreaterThanOrEqual(0)
    }
    for (const center of right.centers) {
      expect(center.y - right.size / 2).toBeGreaterThan(0)
      expect(center.y + right.size / 2).toBeLessThan(phone.height)
    }
  })

  it('vise la case du doigt, ou son nom, mais rien loin de l’arc', () => {
    const layout = arcLayout(6, 'left', phone)
    const third = layout.centers[2]
    expect(nearestArcItem(layout, 'left', third)).toBe(2)
    expect(nearestArcItem(layout, 'left', { x: third.x - layout.size / 2 - 60, y: third.y })).toBe(2)
    expect(
      nearestArcItem(
        layout,
        'left',
        { x: 10, y: third.y },
        layout.centers.map(() => 100),
      ),
    ).toBeNull()
    // Avec un nom court (60 px), toucher bien au-delà de ce nom ne vise rien.
    const short = layout.centers.map(() => 60)
    expect(nearestArcItem(layout, 'left', { x: third.x - layout.size / 2 - 40, y: third.y }, short)).toBe(2)
    expect(
      nearestArcItem(layout, 'left', { x: third.x - layout.size / 2 - 120, y: third.y }, short),
    ).toBeNull()
  })

  it('grossit la case sous le doigt, un peu moins ses voisines', () => {
    expect(magnify(0, 80)).toBeCloseTo(1.28)
    expect(magnify(60, 80)).toBeGreaterThan(1)
    expect(magnify(60, 80)).toBeLessThan(magnify(0, 80))
    expect(magnify(500, 80)).toBe(1)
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
