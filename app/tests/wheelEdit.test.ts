import { describe, expect, it } from 'vitest'
import { SUBJECTS } from '../shared/catalog'
import { defaultWheelConfig, type WheelConfig, wheelConfigSchema } from '../shared/wheelConfig'
import type { SubjectOption } from '../src/lib/subjectSuggestions'
import { type WheelItem, wheelItems, wheelLabel, wheelTrail } from '../src/lib/wheel'
import {
  addNode,
  allFolders,
  bringBack,
  canAddFolder,
  canMoveTo,
  childrenAt,
  deleteFolder,
  forgetTag,
  isBuiltInFolder,
  moveTo,
  newFolderId,
  removeAt,
  removedSubjects,
  reorder,
  restoreFolder,
  shelvedFolders,
  updateFolder,
} from '../src/lib/wheelEdit'

const subjects: SubjectOption[] = SUBJECTS.map((s, index) => ({
  id: s.id,
  label: s.label,
  emoji: s.emoji,
  color: s.color,
  category: s.category,
  sortOrder: index,
}))
const quickTags = [
  { id: 'custom-barriere', label: 'Barrière', emoji: null, color: '#E63946', kind: 'defect' as const },
  { id: 'custom-golden', label: 'Golden hour', emoji: '🌇', color: '#F4A261', kind: 'mood' as const },
]
const labels = (items: WheelItem[]) => items.map(wheelLabel)
const items = (config: WheelConfig, path: string[] = [], list = subjects, page = 0) =>
  labels(wheelItems({ config, subjects: list, quickTags }, path, page))

describe('roue réglable (« Ma roue », demande du 05/12)', () => {
  it('part de la roue d’avant, qui passe la validation du serveur', () => {
    const config = defaultWheelConfig()
    expect(wheelConfigSchema.safeParse(config).success).toBe(true)
    expect(items(config)).toEqual(['Animaux', 'Paysages', 'Humains', 'Scènes de vie', 'Mes tags', 'Chercher'])
    expect(wheelTrail(config, ['animals', 'big-five'])).toEqual(['Animaux', 'Big Five'])
  })

  it('suit l’ordre choisi par glisser-déposer', () => {
    const config = reorder(defaultWheelConfig(), [], 3, 0)
    expect(items(config).slice(0, 2)).toEqual(['Scènes de vie', 'Animaux'])
    const inside = reorder(defaultWheelConfig(), ['animals', 'big-five'], 0, 4)
    expect(items(inside, ['animals', 'big-five']).at(-1)).toBe('Lion')
  })

  it('met le même tag dans plusieurs dossiers, une seule fois dans chacun', () => {
    let config = addNode(defaultWheelConfig(), [], { type: 'tag', id: 'custom-golden' })
    config = addNode(config, ['life'], { type: 'tag', id: 'custom-golden' })
    config = addNode(config, ['life'], { type: 'tag', id: 'custom-golden' })
    expect(items(config).at(-1)).toBe('Golden hour')
    expect(items(config, ['life']).filter((label) => label === 'Golden hour')).toHaveLength(1)
    expect(wheelConfigSchema.safeParse(config).success).toBe(true)
    // « Mes tags » et « Chercher », eux, n'ont qu'une place.
    const moved = addNode(config, ['life'], { type: 'search' })
    expect(items(moved)).not.toContain('Chercher')
  })

  it('retirer un tag d’un dossier le laisse dans les autres', () => {
    const copied = addNode(defaultWheelConfig(), ['life'], { type: 'subject', id: 'lion' })
    const left = removeAt(copied, ['animals', 'big-five'], 0)
    expect(items(left, ['animals', 'big-five'])).not.toContain('Lion')
    expect(items(left, ['life'])).toContain('Lion')
    expect(left.hidden).toEqual([])
    const index = childrenAt(left, ['life'])?.findIndex((n) => n.type === 'subject' && n.id === 'lion') ?? -1
    expect(removeAt(left, ['life'], index).hidden).toEqual(['lion'])
  })

  it('déplacer un tag là où il est déjà ne le double pas', () => {
    const copied = addNode(defaultWheelConfig(), ['life'], { type: 'subject', id: 'lion' })
    const moved = moveTo(copied, ['animals', 'big-five'], 0, ['life'])
    expect(wheelConfigSchema.safeParse(moved).success).toBe(true)
    expect(items(moved, ['animals', 'big-five'])).not.toContain('Lion')
  })

  it('déplace un sujet d’un dossier à l’autre', () => {
    const start = defaultWheelConfig()
    const lion = childrenAt(start, ['animals', 'big-five'])?.findIndex(
      (n) => n.type === 'subject' && n.id === 'lion',
    )
    const config = moveTo(start, ['animals', 'big-five'], lion ?? -1, [])
    expect(items(config, ['animals', 'big-five'])).not.toContain('Lion')
    expect(items(config).at(-1)).toBe('Lion')
  })

  it('retire un sujet pour de bon : il ne revient pas seul, mais revient si on le rajoute', () => {
    const start = defaultWheelConfig()
    let config = removeAt(start, ['animals', 'big-five'], 0)
    expect(items(config, ['animals', 'big-five'])).not.toContain('Lion')
    expect(items(config, ['animals', 'autres-animaux'])).not.toContain('Lion')
    expect(config.hidden).toContain('lion')
    config = addNode(config, ['animals', 'oiseaux'], { type: 'subject', id: 'lion' })
    expect(config.hidden).not.toContain('lion')
    expect(items(config, ['animals', 'oiseaux'])).toContain('Lion')
  })

  it('range un nouveau sujet dans le dossier qui reçoit sa catégorie', () => {
    const withNew = [
      ...subjects,
      { id: 'custom-pont', label: 'Pont', emoji: null, color: null, category: 'landscapes', sortOrder: 99 },
    ]
    // 8 paysages + Pont : il arrive en page 2 du dossier.
    expect(items(defaultWheelConfig(), ['landscapes'], withNew, 1)).toContain('Pont')
    // Si on choisit un autre dossier pour les nouveaux paysages, il y va.
    let config = addNode(defaultWheelConfig(), [], {
      type: 'folder',
      id: 'nouveautes',
      label: 'Nouveautés',
      emoji: '🆕',
      color: '#2A9D8F',
      collects: 'landscapes',
      children: [],
    })
    config = updateFolder(config, [], 1, { collects: undefined })
    expect(items(config, ['nouveautes'], withNew)).toEqual(['Pont'])
    expect(items(config, ['landscapes'], withNew)).not.toContain('Pont')
  })

  it('fait d’un dossier de catégorie vide un choix de catégorie', () => {
    const config = addNode(defaultWheelConfig(), [], {
      type: 'folder',
      id: 'details',
      label: 'Détails',
      emoji: '🔍',
      color: '#6D597A',
      category: 'details',
      children: [],
    })
    const details = wheelItems({ config, subjects, quickTags }, []).find(
      (item) => wheelLabel(item) === 'Détails',
    )
    expect(details).toMatchObject({ kind: 'category', category: 'details', hasSubjects: false })
  })

  it('refuse de mettre un dossier dans lui-même, ou trop profond', () => {
    const config = defaultWheelConfig()
    expect(canMoveTo(config, [], 0, ['animals', 'big-five'])).toBe(false)
    expect(canMoveTo(config, ['animals'], 0, ['landscapes'])).toBe(true)
    expect(canAddFolder(['a', 'b'])).toBe(true)
    expect(canAddFolder(['a', 'b', 'c'])).toBe(false)
    expect(allFolders(config).map(({ folder }) => folder.id)).toContain('big-five')
    expect(newFolderId(config, () => 0.5)).toMatch(/^dossier-[0-9a-f]{6}$/)
  })

  it('le serveur refuse une roue avec une case en double', () => {
    const config = defaultWheelConfig()
    const lion = { type: 'subject' as const, id: 'lion' }
    for (const extra of [[{ type: 'search' as const }], [lion, lion]]) {
      const doubled = { ...config, root: [...config.root, ...extra] }
      expect(wheelConfigSchema.safeParse(doubled).success).toBe(false)
    }
  })
})

describe('dossiers et tags : retirer, remettre, supprimer (retour du 07/12)', () => {
  const rootIndex = (config: WheelConfig, id: string) =>
    config.root.findIndex((node) => node.type === 'folder' && node.id === id)

  it('garde de côté un dossier retiré, et le remet avec son contenu', () => {
    const start = defaultWheelConfig()
    const removed = removeAt(start, [], rootIndex(start, 'animals'))
    expect(wheelConfigSchema.safeParse(removed).success).toBe(true)
    expect(items(removed)).not.toContain('Animaux')
    expect(shelvedFolders(removed).map((folder) => folder.id)).toContain('animals')
    const back = restoreFolder(removed, [], 'animals')
    expect(back.shelf).toBeUndefined()
    expect(back.hidden).toEqual([])
    expect(items(back, ['animals', 'big-five'])).toEqual(items(start, ['animals', 'big-five']))
  })

  it('remet un dossier entier, même si un de ses tags a été mis ailleurs entre-temps', () => {
    const start = defaultWheelConfig()
    const removed = removeAt(start, [], rootIndex(start, 'animals'))
    const moved = addNode(removed, [], { type: 'subject', id: 'lion' })
    const back = restoreFolder(moved, [], 'animals')
    expect(wheelConfigSchema.safeParse(back).success).toBe(true)
    expect(items(back)).toContain('Lion')
    expect(items(back, ['animals', 'big-five'])).toContain('Lion')
  })

  it('propose toujours les dossiers fournis qui ne sont nulle part', () => {
    const bare: WheelConfig = { version: 1, root: [], hidden: [] }
    expect(shelvedFolders(bare).map((folder) => folder.label)).toEqual([
      'Animaux',
      'Paysages',
      'Humains',
      'Scènes de vie',
      'Détails et objets',
      'Autre',
    ])
    expect(items(restoreFolder(bare, [], 'animals'), ['animals'])).toContain('Big Five')
  })

  it('supprime un dossier créé : ses tags retrouvent leur place', () => {
    const start = defaultWheelConfig()
    const created = addNode(start, [], {
      type: 'folder',
      id: 'dossier-abc',
      label: 'Favoris',
      emoji: '⭐',
      color: '#E9A23B',
      children: [],
    })
    const filled = addNode(created, ['dossier-abc'], { type: 'subject', id: 'lion' })
    const folder = filled.root.find((node) => node.type === 'folder' && node.id === 'dossier-abc')
    expect(folder?.type === 'folder' && isBuiltInFolder(folder)).toBe(false)
    const gone = deleteFolder(filled, 'dossier-abc')
    expect(items(gone)).not.toContain('Favoris')
    expect(items(gone, ['animals', 'big-five'])).toContain('Lion')
    // De même s'il avait d'abord été retiré de la roue.
    const shelved = removeAt(filled, [], rootIndex(filled, 'dossier-abc'))
    const later = deleteFolder(shelved, 'dossier-abc')
    expect(later.shelf).toBeUndefined()
    expect(later.hidden).toEqual([])
    expect(items(later, ['animals', 'big-five'])).toContain('Lion')
  })

  it('range les tags retirés dans leur dossier d’origine', () => {
    const start = defaultWheelConfig()
    const removed = removeAt(start, ['animals', 'big-five'], 0)
    const found = removedSubjects(removed, subjects)
    expect(found.get('big-five')?.map((subject) => subject.id)).toEqual(['lion'])
  })

  it('remet un tag masqué dans son dossier d’origine', () => {
    const start = defaultWheelConfig()
    const masked = forgetTag(start, 'lion')
    expect(items(masked, ['animals', 'big-five'])).not.toContain('Lion')
    expect(items(bringBack(masked, 'lion'), ['animals', 'big-five'])).toContain('Lion')
    expect(bringBack(masked, 'custom-x')).toBe(masked)
  })

  it('oublie un tag supprimé, même dans un dossier de côté', () => {
    const start = addNode(defaultWheelConfig(), ['animals'], { type: 'tag', id: 'custom-x' })
    const removed = removeAt(start, [], rootIndex(start, 'animals'))
    expect(JSON.stringify(forgetTag(removed, 'custom-x'))).not.toContain('custom-x')
  })
})
