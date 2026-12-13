import { useEffect, useLayoutEffect } from 'react'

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

/**
 * La couleur que l'iPhone donne à la barre de l'heure dans l'app installée (retour du 13/12) :
 * celle du haut de l'écran affiché. Lue par la bande .status-strip (voir styles.css). Un écran
 * posé par-dessus un autre la reprend, et rend la précédente en se fermant.
 */
export function useTopColor(color: string) {
  useLayoutEffect(() => {
    const root = document.documentElement
    const previous = root.style.getPropertyValue('--top-bg')
    root.style.setProperty('--top-bg', color)
    return () => {
      if (previous) root.style.setProperty('--top-bg', previous)
      else root.style.removeProperty('--top-bg')
    }
  }, [color])
}

/**
 * Un voile posé sur tout l'écran (aide du tri, feuille du bas) : la barre de l'heure s'assombrit
 * avec lui, sinon elle resterait vive au-dessus du voile.
 */
export function useTopShade(shade: string, percent: number) {
  useLayoutEffect(() => {
    const root = document.documentElement
    const previous = root.style.getPropertyValue('--top-bg')
    root.style.setProperty('--top-bg', `color-mix(in srgb, ${shade} ${percent}%, ${previous || 'var(--bg)'})`)
    return () => {
      if (previous) root.style.setProperty('--top-bg', previous)
      else root.style.removeProperty('--top-bg')
    }
  }, [shade, percent])
}
