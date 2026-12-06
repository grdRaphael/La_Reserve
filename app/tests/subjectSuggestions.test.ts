import { describe, expect, it } from 'vitest'
import { SUBJECTS } from '../shared/catalog'
import { type SubjectOption, searchSubjects, suggestSubjects } from '../src/lib/subjectSuggestions'

const subjects: SubjectOption[] = SUBJECTS.map((s, index) => ({
  id: s.id,
  label: s.label,
  emoji: s.emoji,
  color: s.color,
  category: s.category,
  sortOrder: index,
}))

const base = { category: 'animals', subjects, fromFolder: [], fromBurst: [], recent: [], counts: {} }

describe('suggestions de sujets', () => {
  it('ne propose que 5 sujets, tous de la catégorie choisie', () => {
    const result = suggestSubjects(base)
    expect(result).toHaveLength(5)
    expect(result.every((s) => s.category === 'animals')).toBe(true)
  })

  it('met en tête les animaux cités dans le nom du dossier', () => {
    const result = suggestSubjects({ ...base, fromFolder: ['zebre', 'lion'] })
    expect(
      result
        .slice(0, 2)
        .map((s) => s.id)
        .sort(),
    ).toEqual(['lion', 'zebre'])
  })

  it('propose ensuite le sujet déjà choisi pour la même rafale, puis les récents et fréquents', () => {
    const result = suggestSubjects({
      ...base,
      fromFolder: ['girafe'],
      fromBurst: ['guepard'],
      recent: ['hyene'],
      counts: { singe: 40 },
    })
    expect(result.slice(0, 4).map((s) => s.id)).toEqual(['girafe', 'guepard', 'hyene', 'singe'])
  })

  it('place ce que l’IA reconnaît juste après le dossier, devant la rafale (ticket n°43)', () => {
    const result = suggestSubjects({
      ...base,
      fromFolder: ['girafe'],
      fromAi: ['rhinoceros', 'elephant'],
      fromBurst: ['guepard'],
      recent: ['hyene'],
    })
    expect(result.slice(0, 5).map((s) => s.id)).toEqual([
      'girafe',
      'rhinoceros',
      'elephant',
      'guepard',
      'hyene',
    ])
  })

  it('met en premier le sujet dont l’IA est sûre, même devant le dossier', () => {
    const result = suggestSubjects({
      ...base,
      fromFolder: ['lion', 'zebre'],
      fromAi: ['rhinoceros', 'hippopotame'],
      aiLeader: 'rhinoceros',
    })
    expect(result.slice(0, 4).map((s) => s.id)).toEqual(['rhinoceros', 'lion', 'zebre', 'hippopotame'])
  })

  it('ignore une suggestion du dossier qui n’est pas dans la catégorie choisie', () => {
    const result = suggestSubjects({ ...base, category: 'landscapes', fromFolder: ['lion'] })
    expect(result.map((s) => s.id)).not.toContain('lion')
  })

  it('sans catégorie, mélange les catégories (main de cartes, ticket n°30)', () => {
    const result = suggestSubjects({ ...base, category: null, fromFolder: ['savane', 'lion'] })
    expect(result.slice(0, 2).map((s) => s.id)).toEqual(['lion', 'savane'])
    expect(result).toHaveLength(5)
  })
})

describe('recherche « Autre… »', () => {
  it('trouve un sujet sans accents ni majuscules', () => {
    expect(searchSubjects(subjects, 'zebre').map((s) => s.id)).toEqual(['zebre'])
  })

  it('trouve un sujet par un mot de dossier en anglais', () => {
    expect(searchSubjects(subjects, 'baboon').map((s) => s.id)).toEqual(['singe'])
  })

  it('montre toute la liste quand la recherche est vide', () => {
    expect(searchSubjects(subjects, '  ')).toHaveLength(subjects.length)
  })
})
