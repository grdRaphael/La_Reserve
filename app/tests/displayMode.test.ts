import { describe, expect, it } from 'vitest'
import { displayMode } from '../src/lib/displayMode'

describe('mode d’affichage : app installée ou navigateur (retour du 07/12)', () => {
  it('reconnaît l’app ouverte depuis l’écran d’accueil', () => {
    expect(displayMode((query) => query === '(display-mode: standalone)', undefined)).toBe('app')
    expect(displayMode(() => false, true)).toBe('app')
  })

  it('reconnaît Safari ou Chrome', () => {
    expect(displayMode(() => false, false)).toBe('browser')
    expect(displayMode(() => false, undefined)).toBe('browser')
  })
})
