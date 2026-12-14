/**
 * Le zoom de la loupe du comparateur (retours du 14/12) : toutes les photos de la rafale
 * gardent le même zoom, pour regarder l'œil du lion au même endroit sur chacune et voir
 * laquelle est la plus nette. `x` et `y` : le décalage, en pixels, de la scène agrandie
 * depuis le coin en haut à gauche de l'écran ; `scale` : 1 = la photo entière à l'écran.
 */
export type CompareZoom = { scale: number; x: number; y: number }

type Point = { x: number; y: number }
type Size = { width: number; height: number }
/** Où est la photo entière dans l'écran, à zoom 1 (centrée, avec des bandes noires). */
export type PhotoBox = { x: number; y: number; width: number; height: number }

/** La photo entière, centrée dans l'écran sans être rognée. */
export function containBox(screen: Size, ratio: number): PhotoBox {
  const width = Math.min(screen.width, screen.height * ratio)
  const height = width / ratio
  return { x: (screen.width - width) / 2, y: (screen.height - height) / 2, width, height }
}

/** Sur un axe : la photo plus petite que l'écran reste centrée, plus grande elle le couvre. */
function clampAxis(offset: number, scale: number, start: number, length: number, screen: number): number {
  const shown = length * scale
  // « + 0 » : jamais de « −0 », pour que deux zooms identiques soient bien égaux.
  if (shown <= screen) return (screen - shown) / 2 - start * scale + 0
  return Math.min(-start * scale, Math.max(screen - (start + length) * scale, offset)) + 0
}

export const NO_ZOOM: CompareZoom = { scale: 1, x: 0, y: 0 }
export const MAX_ZOOM = 5
/** Le zoom d'un double-tap : assez pour juger la netteté d'un œil ou d'une plume. */
export const DOUBLE_TAP_ZOOM = 3

/**
 * Entre 1 et le zoom maximum ; la photo ne laisse jamais de bord noir là où elle pourrait
 * couvrir l'écran. `box` : la photo à zoom 1 (par défaut, elle remplit toute la zone).
 */
export function clampZoom(zoom: CompareZoom, size: Size, box?: PhotoBox): CompareZoom {
  const photo = box ?? { x: 0, y: 0, width: size.width, height: size.height }
  const scale = Math.min(MAX_ZOOM, Math.max(1, zoom.scale))
  return {
    scale,
    x: clampAxis(zoom.x, scale, photo.x, photo.width, size.width),
    y: clampAxis(zoom.y, scale, photo.y, photo.height, size.height),
  }
}

/** Zoomer jusqu'à `scale` en gardant immobile le point touché (le doigt, la souris). */
export function zoomAt(
  zoom: CompareZoom,
  point: Point,
  scale: number,
  size: Size,
  box?: PhotoBox,
): CompareZoom {
  const next = Math.min(MAX_ZOOM, Math.max(1, scale))
  const ratio = next / zoom.scale
  return clampZoom(
    { scale: next, x: point.x - (point.x - zoom.x) * ratio, y: point.y - (point.y - zoom.y) * ratio },
    size,
    box,
  )
}

/** Un doigt glisse sur la photo agrandie : elle le suit. */
export function panZoom(zoom: CompareZoom, dx: number, dy: number, size: Size, box?: PhotoBox): CompareZoom {
  return clampZoom({ ...zoom, x: zoom.x + dx, y: zoom.y + dy }, size, box)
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
  box?: PhotoBox,
): CompareZoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, start.zoom.scale * (distance / Math.max(1, start.distance))))
  // Le point de la photo (à zoom 1) qui était sous le milieu des doigts.
  const anchor = {
    x: (start.middle.x - start.zoom.x) / start.zoom.scale,
    y: (start.middle.y - start.zoom.y) / start.zoom.scale,
  }
  return clampZoom({ scale, x: middle.x - anchor.x * scale, y: middle.y - anchor.y * scale }, size, box)
}

/** Double-tap : zoomer sur le point touché, ou revenir à la photo entière si on est zoomé. */
export function toggleZoom(zoom: CompareZoom, point: Point, size: Size, box?: PhotoBox): CompareZoom {
  return zoom.scale > 1.01 ? NO_ZOOM : zoomAt(zoom, point, DOUBLE_TAP_ZOOM, size, box)
}

/**
 * La visionneuse « Voir en grand » (retours du 14/12) : le zoom qui fait tenir la photo
 * entière dans l'écran, même s'il faut agrandir une petite image prise sur internet.
 */
export function fitLevel(element: Point, area: Point): number {
  if (element.x <= 0 || element.y <= 0) return 1
  return Math.min(area.x / element.x, area.y / element.y)
}
