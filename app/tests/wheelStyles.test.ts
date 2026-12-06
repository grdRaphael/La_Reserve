import { describe, expect, it } from 'vitest'
import { SUBJECTS } from '../shared/catalog'
import { defaultWheelConfig } from '../shared/wheelConfig'
import { FLUENT_3D, fluentCandidates } from '../src/lib/fluentEmoji'
import type { SubjectOption } from '../src/lib/subjectSuggestions'
import { FAN_ITEM, type QuickTagOption, wheelEmoji, wheelItems, wheelLabel } from '../src/lib/wheel'
import { allWheelItems, isWheelStyle, rayTree, ringLayout, WHEEL_STYLES } from '../src/lib/wheelStyles'

const subjects: SubjectOption[] = SUBJECTS.map((s, index) => ({
  id: s.id,
  label: s.label,
  emoji: s.emoji,
  color: s.color,
  category: s.category,
  sortOrder: index,
}))
const source = (quickTags: QuickTagOption[] = []) => ({ config: defaultWheelConfig(), subjects, quickTags })

describe('les styles de roue (retour du 06/12)', () => {
  it('propose six styles, dont l’éventail actuel', () => {
    expect(WHEEL_STYLES.map((style) => style.id)).toEqual([
      'fan',
      'glass',
      'ring',
      'pie',
      'ray-slices',
      'ray-bubbles',
    ])
    expect(isWheelStyle('pie')).toBe(true)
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

  it('ray-menu reçoit toutes les cases d’un niveau, sans « Plus… »', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      id: `t${index}`,
      label: `Perso ${index}`,
      kind: 'free',
      emoji: '🏷️',
      color: '#9D7BD8',
    })) as QuickTagOption[]
    const firstPage = wheelItems(source(many), ['tags'], 0)
    expect(firstPage.at(-1)?.kind).toBe('more')
    const all = allWheelItems(source(many), ['tags'])
    expect(all.some((item) => item.kind === 'more')).toBe(false)
    expect(all.filter((item) => item.kind === 'quick')).toHaveLength(12)
  })

  it('l’arbre de ray-menu contient les dossiers et retrouve chaque case choisie', () => {
    const { nodes, byId } = rayTree(source(), wheelLabel, wheelEmoji)
    const animals = nodes.find((node) => node.label === 'Animaux')
    expect(animals?.children?.length).toBeGreaterThan(0)
    const ids = new Set<string>()
    const walk = (list: typeof nodes) => {
      for (const node of list) {
        expect(ids.has(node.id)).toBe(false)
        ids.add(node.id)
        expect(byId.get(node.id)).toBeDefined()
        if (node.children) walk(node.children)
      }
    }
    walk(nodes)
    const lion = [...byId.values()].find((item) => item.kind === 'subject' && item.subject.id === 'lion')
    expect(lion).toBeDefined()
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
