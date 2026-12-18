import { useLayoutEffect, useRef } from 'react'

/**
 * Les couleurs de la page et de la barre de l'heure s'empilent : chaque écran ouvert pose sa
 * couche par-dessus la précédente, et la retire en se fermant. Une couche qui change de couleur
 * garde sa place (18/12 : la palette du Refuge, allumée depuis les réglages ouverts sur
 * l'accueil, laissait sinon l'ancienne couleur de l'accueil à la fermeture des réglages).
 */
type Layer = { paint: (below: string | null) => string }

export function layerStack(apply: (color: string | null) => void) {
  const layers: Layer[] = []
  const refresh = () => apply(layers.reduce<string | null>((below, layer) => layer.paint(below), null))
  return {
    refresh,
    push(layer: Layer) {
      layers.push(layer)
      refresh()
      return () => {
        layers.splice(layers.indexOf(layer), 1)
        refresh()
      }
    },
  }
}

function useLayer(stack: ReturnType<typeof layerStack>, paint: Layer['paint'], key: string) {
  const layer = useRef<Layer>({ paint })
  layer.current.paint = paint
  useLayoutEffect(() => stack.push(layer.current), [stack])
  // biome-ignore lint/correctness/useExhaustiveDependencies: la clé résume la couleur peinte.
  useLayoutEffect(() => stack.refresh(), [stack, key])
}

let firstThemeColor: string | null | undefined

const pageStack = layerStack((color) => {
  const root = document.documentElement
  const meta = document.querySelector('meta[name="theme-color"]')
  if (firstThemeColor === undefined) firstThemeColor = meta?.getAttribute('content') ?? null
  if (color) root.style.setProperty('--page-bg', color)
  else root.style.removeProperty('--page-bg')
  const themeColor = color ?? firstThemeColor
  if (themeColor) meta?.setAttribute('content', themeColor)
})

const topStack = layerStack((color) => {
  const root = document.documentElement
  if (color) root.style.setProperty('--top-bg', color)
  else root.style.removeProperty('--top-bg')
})

/** La page et la barre de l'iPhone prennent la couleur du bas de l'écran (retour du 04/12). */
export function usePageColor(color: string) {
  useLayer(pageStack, () => color, color)
}

/**
 * La couleur que l'iPhone donne à la barre de l'heure dans l'app installée (retour du 13/12) :
 * celle du haut de l'écran affiché. Lue par la bande .status-strip (voir styles.css). Un écran
 * posé par-dessus un autre la reprend, et rend la précédente en se fermant.
 */
export function useTopColor(color: string) {
  useLayer(topStack, () => color, color)
}

/**
 * Un voile posé sur tout l'écran (aide du tri, feuille du bas) : la barre de l'heure s'assombrit
 * avec lui, sinon elle resterait vive au-dessus du voile.
 */
export function useTopShade(shade: string, percent: number) {
  useLayer(
    topStack,
    (below) => `color-mix(in srgb, ${shade} ${percent}%, ${below || 'var(--bg)'})`,
    `${shade} ${percent}`,
  )
}
