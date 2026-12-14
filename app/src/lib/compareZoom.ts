/**
 * Le zoom synchronisé du comparateur (retours du 14/12) : les deux photos comparées reçoivent
 * le même zoom, pour regarder l'œil du lion au même endroit sur les deux et voir laquelle est
 * la plus nette. `x` et `y` : le décalage de la photo agrandie, en pixels, depuis le coin en
 * haut à gauche de la zone ; `scale` : 1 = la photo tient dans la zone.
 */
export type CompareZoom = { scale: number; x: number; y: number }

type Point = { x: number; y: number }
type Size = { width: number; height: number }

export const NO_ZOOM: CompareZoom = { scale: 1, x: 0, y: 0 }
export const MAX_ZOOM = 5
/** Le zoom d'un double-tap : assez pour juger la netteté d'un œil ou d'une plume. */
export const DOUBLE_TAP_ZOOM = 3

/** La photo agrandie couvre toujours toute la zone : ni bord noir, ni zoom en dessous de 1. */
export function clampZoom(zoom: CompareZoom, size: Size): CompareZoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, zoom.scale))
  return {
    scale,
    x: Math.min(0, Math.max(size.width * (1 - scale), zoom.x)),
    y: Math.min(0, Math.max(size.height * (1 - scale), zoom.y)),
  }
}

/** Zoomer jusqu'à `scale` en gardant immobile le point touché (le doigt, la souris). */
export function zoomAt(zoom: CompareZoom, point: Point, scale: number, size: Size): CompareZoom {
  const next = Math.min(MAX_ZOOM, Math.max(1, scale))
  const ratio = next / zoom.scale
  return clampZoom(
    { scale: next, x: point.x - (point.x - zoom.x) * ratio, y: point.y - (point.y - zoom.y) * ratio },
    size,
  )
}

/**
 * Pincer à deux doigts : l'écart entre les doigts règle le zoom, et le point de la photo qui
 * était entre les doigts au départ reste entre eux (on zoome et on se déplace d'un même geste).
 */
export function pinchZoom(
  start: { zoom: CompareZoom; middle: Point; distance: number },
  middle: Point,
  distance: number,
  size: Size,
): CompareZoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, start.zoom.scale * (distance / Math.max(1, start.distance))))
  // Le point de la photo (à zoom 1) qui était sous le milieu des doigts.
  const anchor = {
    x: (start.middle.x - start.zoom.x) / start.zoom.scale,
    y: (start.middle.y - start.zoom.y) / start.zoom.scale,
  }
  return clampZoom({ scale, x: middle.x - anchor.x * scale, y: middle.y - anchor.y * scale }, size)
}

/** Double-tap : zoomer sur le point touché, ou revenir à la photo entière si on est zoomé. */
export function toggleZoom(zoom: CompareZoom, point: Point, size: Size): CompareZoom {
  return zoom.scale > 1.01 ? NO_ZOOM : zoomAt(zoom, point, DOUBLE_TAP_ZOOM, size)
}

/**
 * La visionneuse « Voir en grand » (retours du 14/12) : le zoom qui fait tenir la photo
 * entière dans l'écran, même s'il faut agrandir une petite image prise sur internet.
 */
export function fitLevel(element: Point, area: Point): number {
  if (element.x <= 0 || element.y <= 0) return 1
  return Math.min(area.x / element.x, area.y / element.y)
}
