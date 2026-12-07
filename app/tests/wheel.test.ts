import { describe, expect, it } from 'vitest'
import { SUBJECTS } from '../shared/catalog'
import { defaultWheelConfig, type WheelFolder } from '../shared/wheelConfig'
import type { SubjectOption } from '../src/lib/subjectSuggestions'
import {
  FAN_ITEM,
  FAN_RADIUS,
  fanItems,
  fanLayout,
  fanSide,
  fitAnchor,
  fitItem,
  nearestItem,
  type QuickTagOption,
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

/** La roue de départ, avec ces sujets et ces étiquettes. */
const source = (list: SubjectOption[] = subjects, quickTags: QuickTagOption[] = []) => ({
  config: defaultWheelConfig(),
  subjects: list,
  quickTags,
})
const animalFolders = (
  defaultWheelConfig().root.find((node) => node.type === 'folder' && node.id === 'animals') as WheelFolder
).children as WheelFolder[]

describe('la roue des sujets (ticket n°30)', () => {
  it('commence par les 4 catégories principales et la recherche', () => {
    const items = wheelItems(source(), [])
    expect(labels(items)).toEqual([
      'Animaux',
      'Paysages',
      'Humains',
      'Scènes de vie',
      'Mes catégories',
      'Chercher',
    ])
  })

  it('range les 23 animaux en familles, et chaque animal dans une seule famille', () => {
    expect(labels(wheelItems(source(), ['animals']))).toEqual(animalFolders.map((group) => group.label))
    const all = animalFolders.flatMap((group) => wheelItems(source(), ['animals', group.id]))
    const animals = SUBJECTS.filter((subject) => subject.category === 'animals')
    expect(all).toHaveLength(animals.length)
    expect(labels(wheelItems(source(), ['animals', 'big-five']))).toEqual([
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
    expect(labels(wheelItems(source(withNew), ['animals', 'autres-animaux']))).toContain('Pangolin')
  })

  it('montre directement les paysages, et passe en pages au-delà de 8 cases', () => {
    expect(wheelItems(source(), ['landscapes'])).toHaveLength(8)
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
    const first = wheelItems(source(many), ['landscapes'])
    expect(first).toHaveLength(WHEEL_MAX)
    expect(first.at(-1)).toEqual({ kind: 'more', page: 1 })
    expect(labels(wheelItems(source(many), ['landscapes'], 1))).toContain('Paysage 2')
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
    for (const count of [3, 5, 7, 9, 10]) {
      for (const point of fanLayout(count, 'left')) expect(point.x < 1 || point.y < 0).toBe(true)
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

  it('réduit les grandes bulles juste assez pour que la roue tienne à l’écran', () => {
    const box = { width: 393, height: 562 }
    const fit = (count: number) => fitItem(78, (item) => fanLayout(count, 'left', item), box)
    expect(fit(7)).toBe(78)
    expect(fit(11)).toBeLessThan(78)
    expect(fit(40)).toBe(FAN_ITEM)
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

  it('place Retour au début de l’arc et Fermer à la fin, comme les autres cases', () => {
    expect(fanItems(source(), []).map((item) => item.kind)).toEqual([
      'category',
      'category',
      'category',
      'category',
      'tags',
      'search',
      'close',
    ])
    const animals = fanItems(source(), ['animals'])
    expect(animals[0]?.kind).toBe('back')
    expect(animals.at(-1)?.kind).toBe('close')
  })
})

describe('étiquettes perso dans la roue (retour du 04/12)', () => {
  const quick = [
    { id: 'barriere', label: 'Barrière', emoji: null, color: '#E63946', kind: 'defect' as const },
    { id: 'golden', label: 'Golden hour', emoji: '🌇', color: '#F4A261', kind: 'mood' as const },
  ]

  it('range les étiquettes dans leur dossier, avec de quoi en créer une', () => {
    expect(labels(wheelItems(source(subjects, quick), ['tags']))).toEqual([
      'Barrière',
      'Golden hour',
      'Nouvelle',
    ])
    expect(fanItems(source(subjects, quick), ['tags']).map((item) => item.kind)).toEqual([
      'back',
      'quick',
      'quick',
      'create',
      'close',
    ])
  })

  it('passe en pages quand il y a beaucoup d’étiquettes', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `t${i}`,
      label: `Étiquette ${i}`,
      emoji: null,
      color: null,
      kind: 'free' as const,
    }))
    const first = wheelItems(source(subjects, many), ['tags'])
    expect(first).toHaveLength(8)
    expect(first.at(-1)?.kind).toBe('more')
  })
})
