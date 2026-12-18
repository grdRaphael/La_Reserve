import { describe, expect, it } from 'vitest'
import { layerStack } from '../src/lib/usePageColor'

describe('pile des couleurs de page', () => {
  it('rend la nouvelle couleur du dessous quand on ferme la couche du dessus', () => {
    const painted: (string | null)[] = []
    const stack = layerStack((color) => painted.push(color))
    const home = { paint: () => 'violet' }
    stack.push(home)
    const closeSettings = stack.push({ paint: () => 'noir' })

    // L'accueil change de couleur pendant que les réglages sont ouverts par-dessus.
    home.paint = () => 'lilas'
    stack.refresh()
    expect(painted.at(-1)).toBe('noir')

    closeSettings()
    expect(painted.at(-1)).toBe('lilas')
  })

  it('assombrit la couleur du dessous pour un voile, et revient à rien quand tout est fermé', () => {
    const painted: (string | null)[] = []
    const stack = layerStack((color) => painted.push(color))
    const closeHome = stack.push({ paint: () => 'lilas' })
    const closeVeil = stack.push({ paint: (below) => `voile sur ${below}` })
    expect(painted.at(-1)).toBe('voile sur lilas')
    closeVeil()
    closeHome()
    expect(painted.at(-1)).toBeNull()
  })
})
