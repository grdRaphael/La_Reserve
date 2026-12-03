import { describe, expect, it } from 'vitest'
import { SUBJECTS } from '../shared/catalog'
import type { SubjectOption } from '../src/lib/subjectSuggestions'
import {
  ANIMAL_GROUPS,
  FAN_ITEM,
  FAN_RADIUS,
  fanControls,
  fanItems,
  fanLayout,
  fanSide,
  fitAnchor,
  nearestItem,
  shortLabel,
  WHEEL_MAX,
  type WheelItem,
  wheelItems,
  wheelLabel,
} from '../src/lib/wheel'

const subjects: SubjectOption[] = SUBJECTS.map((s, index) => ({
  id: s.id,
  label: s.label,
  emoji: s.emoji,
  color: s.color,
  category: s.category,
  sortOrder: index,
}))

const labels = (items: WheelItem[]) => items.map(wheelLabel)

describe('la roue des sujets (ticket n°30)', () => {
  it('commence par les 4 catégories principales et la recherche', () => {
    const items = wheelItems([], subjects)
    expect(labels(items)).toEqual(['Animaux', 'Paysages', 'Humains', 'Scènes de vie', 'Chercher'])
  })

  it('range les 23 animaux en familles, et chaque animal dans une seule famille', () => {
    expect(labels(wheelItems(['animals'], subjects))).toEqual(ANIMAL_GROUPS.map((group) => group.label))
    const all = ANIMAL_GROUPS.flatMap((group) => wheelItems(['animals', group.id], subjects))
    const animals = SUBJECTS.filter((subject) => subject.category === 'animals')
    expect(all).toHaveLength(animals.length)
    expect(labels(wheelItems(['animals', 'big-five'], subjects))).toEqual([
      'Lion',
      'Léopard',
      'Éléphant',
      'Buffle',
      'Rhinocéros',
    ])
  })

  it('met un animal créé pendant le tri dans la famille « Autres »', () => {
    const withNew = [
      ...subjects,
      { id: 'pangolin', label: 'Pangolin', emoji: null, color: null, category: 'animals', sortOrder: 99 },
    ]
    expect(labels(wheelItems(['animals', 'autres-animaux'], withNew))).toContain('Pangolin')
  })

  it('montre directement les paysages, et passe en pages au-delà de 8 cases', () => {
    expect(wheelItems(['landscapes'], subjects)).toHaveLength(8)
    const many = [
      ...subjects,
      ...Array.from({ length: 3 }, (_, i) => ({
        id: `p${i}`,
        label: `Paysage ${i}`,
        emoji: null,
        color: null,
        category: 'landscapes',
        sortOrder: 100 + i,
      })),
    ]
    const first = wheelItems(['landscapes'], many)
    expect(first).toHaveLength(WHEEL_MAX)
    expect(first.at(-1)).toEqual({ kind: 'more', page: 1 })
    expect(labels(wheelItems(['landscapes'], many, 1))).toContain('Paysage 2')
  })
})

describe('l’éventail à côté du pouce (retour du 03/12)', () => {
  it('s’ouvre vers la gauche quand le pouce est à droite, et inversement', () => {
    expect(fanSide(300, 375)).toBe('left')
    expect(fanSide(80, 375)).toBe('right')
    const left = fanLayout(7, 'left')
    expect(left.every((point) => point.x < 90)).toBe(true)
    const right = fanLayout(7, 'right')
    expect(right.every((point) => point.x > -90)).toBe(true)
  })

  it('ne met jamais de case sous le pouce (en bas, du côté de la main)', () => {
    for (const count of [3, 5, 7, 9]) {
      for (const point of fanLayout(count, 'left')) expect(point.x < 0 || point.y < 0).toBe(true)
    }
  })

  it('écarte assez les cases pour qu’elles ne se chevauchent pas', () => {
    for (const count of [5, 8, 9]) {
      const points = fanLayout(count, 'left')
      for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1]
        const b = points[i]
        if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(FAN_ITEM)
      }
    }
  })

  it('vise la case la plus proche du doigt', () => {
    const points = [
      { x: -100, y: 0 },
      { x: 0, y: -100 },
    ]
    expect(nearestItem({ x: -90, y: 10 }, points)).toBe(0)
    expect(nearestItem({ x: 5, y: -95 }, points)).toBe(1)
    expect(nearestItem({ x: 0, y: 0 }, points)).toBeNull()
  })

  it('ne met plus « Retour » dans l’éventail : il est dans le titre', () => {
    expect(fanItems(['animals'], subjects).some((item) => item.kind === 'back')).toBe(false)
  })

  it('décale l’éventail pour qu’il reste dans la zone', () => {
    const points = fanLayout(7, 'left')
    const anchor = fitAnchor({ x: 300, y: 40 }, points, { width: 375, height: 500 })
    for (const point of points) {
      expect(anchor.y + point.y).toBeGreaterThanOrEqual(FAN_ITEM / 2)
      expect(anchor.x + point.x).toBeGreaterThanOrEqual(FAN_ITEM / 2)
    }
  })
})

describe('noms courts autour des cases', () => {
  it('raccourcit les noms trop longs pour tenir autour d’une case', () => {
    expect(shortLabel('Antilope / gazelle / impala')).toBe('Antilope')
    expect(shortLabel('Lycaon (chien sauvage)')).toBe('Lycaon')
    expect(shortLabel('Ciel et coucher de soleil')).toBe('Ciel')
    expect(shortLabel('Compagnons de voyage')).toBe('Compagnons')
    expect(shortLabel('Animaux domestiques')).toBe('Domestiques')
    expect(shortLabel('Lac et rivière')).toBe('Lac et rivière')
  })

  it('tous les sujets de la liste ont un nom court', () => {
    for (const subject of SUBJECTS) expect(shortLabel(subject.label).length).toBeLessThanOrEqual(14)
  })
})

describe('éventail resserré, avec Fermer et Retour au centre (retour du 03/12)', () => {
  it('garde les cases près du pouce', () => {
    for (const count of [5, 7]) {
      for (const point of fanLayout(count, 'left')) {
        expect(Math.hypot(point.x, point.y)).toBeLessThanOrEqual(FAN_RADIUS + 15)
      }
    }
  })

  it('met Fermer au point de départ et Retour entre le centre et les cases', () => {
    const positions = fanLayout(5, 'left')
    const { close, back } = fanControls(positions)
    expect(close).toEqual({ x: 0, y: 0 })
    expect(Math.round(Math.hypot(back.x, back.y))).toBe(56)
    expect(back.x).toBeLessThan(0)
  })
})
