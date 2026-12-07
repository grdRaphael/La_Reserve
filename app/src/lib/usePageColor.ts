import { useEffect } from 'react'

/** La page et la barre de l'iPhone prennent la couleur du bas de l'écran (retour du 04/12). */
export function usePageColor(color: string) {
  useEffect(() => {
    const root = document.documentElement
    const meta = document.querySelector('meta[name="theme-color"]')
    const previous = meta?.getAttribute('content') ?? null
    root.style.setProperty('--page-bg', color)
    meta?.setAttribute('content', color)
    return () => {
      root.style.removeProperty('--page-bg')
      if (previous) meta?.setAttribute('content', previous)
    }
  }, [color])
}
