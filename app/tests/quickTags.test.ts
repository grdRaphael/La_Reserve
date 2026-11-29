import { describe, expect, it } from 'vitest'
import type { TagDto } from '../shared/api'
import { suggestUsages } from '../shared/usageRules'
import { rankQuickTags } from '../src/lib/quickTags'
import { type Draft, gesturesForDraft, newDraft, toggleQuickTag, usagesOf } from '../src/lib/sortFlow'

function tag(id: string, photoCount = 0, kind: TagDto['kind'] = 'free'): TagDto {
  return {
    id,
    kind,
    category: null,
    label: id,
    color: null,
    emoji: null,
    isCustom: true,
    sortOrder: 0,
    hidden: false,
    photoCount,
  }
}

describe('tags rapides (ticket n°23)', () => {
  it('montre d’abord les tags posés, puis les récents, puis les plus utilisés', () => {
    const tags = [tag('brume', 1), tag('barriere', 9), tag('nuit', 3), tag('reflet', 0)]
    expect(rankQuickTags(tags, ['reflet'], ['nuit']).map((t) => t.id)).toEqual([
      'reflet',
      'nuit',
      'barriere',
      'brume',
    ])
  })

  it('pose puis retire un tag d’un tap, et l’enregistre avec la photo', () => {
    let draft: Draft = newDraft('p1', { width: 6000, height: 4000 })
    draft = toggleQuickTag(draft, { id: 'brume', kind: 'mood' })
    draft = toggleQuickTag(draft, { id: 'nuit', kind: 'mood' })
    draft = toggleQuickTag(draft, { id: 'brume', kind: 'mood' })
    expect(draft.quickTags.map((t) => t.id)).toEqual(['nuit'])
    expect(gesturesForDraft(draft)).toContainEqual({ type: 'photo.tag', photoId: 'p1', tagId: 'nuit' })
  })

  it('un tag « défaut » (barrière) retire l’Expo proposée, sans empêcher de la forcer', () => {
    let draft: Draft = { ...newDraft('p1', { width: 6000, height: 4000 }), love: 4, sharpness: 3 }
    expect(usagesOf(draft).find((u) => u.usage === 'expo')?.enabled).toBe(true)
    draft = toggleQuickTag(draft, { id: 'barriere', kind: 'defect' })
    expect(usagesOf(draft).find((u) => u.usage === 'expo')).toEqual({
      usage: 'expo',
      enabled: false,
      forced: false,
    })
    expect(usagesOf(draft).find((u) => u.usage === 'insta')?.enabled).toBe(true)
    expect(suggestUsages({ love: 4, sharpness: 3, width: 6000, height: 4000, hasDefect: true }).expo).toBe(
      false,
    )
  })
})
