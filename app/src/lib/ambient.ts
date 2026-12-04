/**
 * Fond adaptatif de l'écran de tri (ticket n°30). La couleur ne reprend pas celle de la
 * photo : elle est choisie pour la faire ressortir. On regarde quelles teintes occupent la
 * photo, puis on prend, dans une petite palette de fonds flatteurs, celle qui s'en éloigne
 * le plus. Une photo de savane ou de verdure donne un violet, une photo déjà violette ou
 * bleue donne un vert d'eau ou un bordeaux.
 */

export type Ambient = { hue: number; saturation: number; lightness: number }

/** Fonds possibles, avec une petite préférence pour le violet (le plus flatteur en général). */
export const AMBIENT_HUES: readonly { hue: number; bonus: number }[] = [
  { hue: 262, bonus: 0.25 }, // violet
  { hue: 238, bonus: 0.12 }, // indigo
  { hue: 290, bonus: 0.06 }, // prune
  { hue: 205, bonus: 0 }, // bleu pétrole
  { hue: 172, bonus: 0 }, // vert d'eau
  { hue: 145, bonus: 0 }, // vert forêt
  { hue: 335, bonus: 0 }, // bordeaux
]

/** Fond par défaut (photo sans couleur, en noir et blanc, ou pas encore lue). */
export const DEFAULT_AMBIENT: Ambient = { hue: 262, saturation: 45, lightness: 38 }

/** Au-delà de cet écart (en degrés), une teinte de la photo ne gêne plus le fond. */
const HUE_WINDOW = 60
const BINS = 36

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const red = r / 255
  const green = g / 255
  const blue = b / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const l = (max + min) / 2
  const chroma = max - min
  if (chroma === 0) return { h: 0, s: 0, l }
  const s = chroma / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === red) h = ((green - blue) / chroma) % 6
  else if (max === green) h = (blue - red) / chroma + 2
  else h = (red - green) / chroma + 4
  return { h: (h * 60 + 360) % 360, s, l }
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/**
 * Couleur de fond pour une photo, d'après ses pixels (RGBA, par exemple une vignette
 * réduite à 24 × 24). Calcul pur : aucun accès au navigateur, donc facile à tester.
 */
export function ambientFromPixels(data: ArrayLike<number>): Ambient {
  const bins = new Array<number>(BINS).fill(0)
  let colorWeight = 0
  let luminance = 0
  let pixels = 0
  for (let i = 0; i + 3 < data.length; i += 4) {
    const { h, s, l } = rgbToHsl(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0)
    luminance += l
    pixels += 1
    // Les gris, les noirs et les blancs ne comptent pas : seules les vraies couleurs gênent.
    const weight = s * (1 - Math.abs(2 * l - 1))
    if (weight < 0.08) continue
    const bin = Math.floor(h / (360 / BINS)) % BINS
    bins[bin] = (bins[bin] ?? 0) + weight
    colorWeight += weight
  }
  if (pixels === 0) return DEFAULT_AMBIENT
  const meanLuminance = luminance / pixels
  // Photo claire : fond un peu plus sombre, et inversement, pour garder le contraste.
  const lightness = Math.round(Math.min(44, Math.max(30, 38 - (meanLuminance - 0.5) * 20)))
  if (colorWeight / pixels < 0.02) return { ...DEFAULT_AMBIENT, lightness }

  let best = AMBIENT_HUES[0] ?? { hue: DEFAULT_AMBIENT.hue, bonus: 0 }
  let bestScore = Number.POSITIVE_INFINITY
  for (const candidate of AMBIENT_HUES) {
    let overlap = 0
    bins.forEach((weight, bin) => {
      const distance = hueDistance(candidate.hue, (bin + 0.5) * (360 / BINS))
      if (distance < HUE_WINDOW) overlap += weight * (1 - distance / HUE_WINDOW)
    })
    const score = overlap / colorWeight - candidate.bonus
    if (score < bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return { hue: best.hue, saturation: DEFAULT_AMBIENT.saturation, lightness }
}

export function ambientCss(ambient: Ambient): string {
  return `hsl(${ambient.hue} ${ambient.saturation}% ${ambient.lightness}%)`
}

const cache = new Map<string, Ambient>()

/**
 * Lit la vignette (400 px, déjà servie par l'app, donc lisible par un canevas) et en
 * déduit le fond. Résultat gardé par photo : il ne se calcule qu'une fois.
 */
export async function ambientOf(photo: { id: string; thumbUrl: string }): Promise<Ambient> {
  const known = cache.get(photo.id)
  if (known) return known
  const image = new Image()
  image.decoding = 'async'
  image.src = photo.thumbUrl
  await image.decode()
  const size = 24
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return DEFAULT_AMBIENT
  context.drawImage(image, 0, 0, size, size)
  const ambient = ambientFromPixels(context.getImageData(0, 0, size, size).data)
  cache.set(photo.id, ambient)
  return ambient
}

/**
 * Couleur du bas de l'écran de tri (le fond assombri par le dégradé), pour la page et la
 * barre de l'iPhone : en app sur l'écran d'accueil, aucune bande d'une autre couleur.
 */
export function ambientEdgeCss(ambient: Ambient): string {
  return `hsl(${ambient.hue} ${ambient.saturation}% ${Math.round(ambient.lightness * 0.58)}%)`
}
