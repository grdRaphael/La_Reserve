import { describe, expect, it } from 'vitest'
import { SUBJECTS } from '../shared/catalog'
import type { SubjectOption } from '../src/lib/subjectSuggestions'
import {
  ANIMAL_GROUPS,
  opensSubWheel,
  WHEEL_MAX,
  type WheelItem,
  wheelIndexAt,
  wheelItems,
  wheelLabel,
  wheelPosition,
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
  it('commence par les 6 catégories et la recherche', () => {
    const items = wheelItems([], subjects)
    expect(items).toHaveLength(7)
    expect(items.at(-1)?.kind).toBe('search')
    const details = items.find((item) => item.kind === 'category' && item.id === 'details')
    expect(details && opensSubWheel(details)).toBe(false)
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

  it('vise une case par la direction du doigt, la première en haut', () => {
    expect(wheelIndexAt(0, -80, 8)).toBe(0)
    expect(wheelIndexAt(80, 0, 8)).toBe(2)
    expect(wheelIndexAt(0, 80, 8)).toBe(4)
    expect(wheelIndexAt(-80, 0, 8)).toBe(6)
    expect(wheelIndexAt(-60, -60, 8)).toBe(7)
    expect(wheelIndexAt(5, 5, 8)).toBeNull()
  })

  it('place les cases en cercle autour du centre', () => {
    const top = wheelPosition(0, 4, 100)
    const right = wheelPosition(1, 4, 100)
    expect(Math.round(top.x)).toBe(0)
    expect(Math.round(top.y)).toBe(-100)
    expect(Math.round(right.x)).toBe(100)
    expect(wheelIndexAt(right.x, right.y, 4)).toBe(1)
  })
})
