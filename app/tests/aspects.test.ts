import { describe, expect, it } from 'vitest'
import { ASPECT_TAGS, ASPECT_TOOLS, FOCUS_TOOL, isAspectTag, stopIndex } from '../shared/aspects'
import { FLICK_SPEED, releaseStop } from '../src/lib/dial'
import { gesturesForDraft, newDraft, setAspect } from '../src/lib/sortFlow'
import { cleanToolIds, DEFAULT_PHOTO_TOOLS } from '../src/lib/usePhotoTools'

describe('règle photo : un coup sec, un cran (retour du 07/12)', () => {
  const fast = FLICK_SPEED * 4

  it('un coup sec avance d’un seul cran, même fort', () => {
    expect(releaseStop({ start: 0, position: 0.3, speed: fast, last: 2 })).toBe(1)
    expect(releaseStop({ start: 0, position: 1.4, speed: fast * 3, last: 2 })).toBe(1)
    expect(releaseStop({ start: 1, position: 1.2, speed: fast, last: 2 })).toBe(2)
  })

  it('un coup sec vers l’autre sens recule d’un cran, sans sortir de la règle', () => {
    expect(releaseStop({ start: 2, position: 1.8, speed: -fast, last: 2 })).toBe(1)
    expect(releaseStop({ start: 0, position: -0.2, speed: -fast, last: 2 })).toBe(0)
    expect(releaseStop({ start: 2, position: 2.2, speed: fast, last: 2 })).toBe(2)
  })

  it('un glissement lent s’arrête au cran le plus proche, même loin', () => {
    expect(releaseStop({ start: 0, position: 1.9, speed: 0.2, last: 2 })).toBe(2)
    expect(releaseStop({ start: 0, position: 0.4, speed: 0.5, last: 2 })).toBe(0)
  })
})

describe('aspects photo réglés avec la bague (tickets n°61 et n°62)', () => {
  it('commence par la mise au point, puis les autres outils, chacun avec un cran « rien »', () => {
    expect(ASPECT_TOOLS[0]).toBe(FOCUS_TOOL)
    for (const tool of ASPECT_TOOLS.slice(1)) expect(tool.stops[0]?.tagId).toBeNull()
  })

  it('donne à chaque valeur un tag unique et lisible', () => {
    const ids = ASPECT_TAGS.map((tag) => tag.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('aspect-cadrage-gros-plan-tete')
    expect(ids.every(isAspectTag)).toBe(true)
    expect(ASPECT_TAGS.find((tag) => tag.id === 'aspect-regard-vers-l-objectif')?.label).toBe(
      'Regard : Vers l’objectif',
    )
  })

  it('place la bague sur le bon cran', () => {
    expect(stopIndex(FOCUS_TOOL, { sharpness: null, tagId: null })).toBe(0)
    expect(stopIndex(FOCUS_TOOL, { sharpness: 1, tagId: null })).toBe(2)
    const framing = ASPECT_TOOLS[1]
    if (!framing) throw new Error('outil manquant')
    expect(stopIndex(framing, { sharpness: null, tagId: 'aspect-cadrage-portrait' })).toBe(2)
  })

  it('enregistre un aspect par outil, et rien quand la bague revient au départ', () => {
    let draft = setAspect(newDraft('p1'), 'cadrage', 'aspect-cadrage-portrait')
    draft = setAspect(draft, 'cadrage', 'aspect-cadrage-gros-plan-tete')
    draft = setAspect(draft, 'fond', 'aspect-fond-propre')
    const tags = gesturesForDraft(draft).flatMap((g) => (g.type === 'photo.tag' ? [g.tagId] : []))
    expect(tags).toEqual(['aspect-cadrage-gros-plan-tete', 'aspect-fond-propre'])
    expect(setAspect(draft, 'fond', null).aspects).toEqual({ cadrage: 'aspect-cadrage-gros-plan-tete' })
  })
})

describe('outils de la règle choisis dans les réglages (retour du 07/12)', () => {
  it('propose la mise au point et le cadrage au départ', () => {
    expect(DEFAULT_PHOTO_TOOLS).toEqual(['nettete', 'cadrage'])
  })

  it('garde toujours la mise au point, dans l’ordre du catalogue, sans outils inconnus', () => {
    expect(cleanToolIds(['fond', 'inconnu', 'regard'])).toEqual(['nettete', 'regard', 'fond'])
    expect(cleanToolIds([])).toEqual(['nettete'])
  })
})
