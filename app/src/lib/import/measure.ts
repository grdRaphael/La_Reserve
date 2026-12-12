/**
 * Netteté et empreinte visuelle d'une photo, calculées dans le navigateur (ticket n°14),
 * comme le script (importer/reserve_import/images.py), sur l'image de travail de 3 000 px.
 */

/** Grille de zones pour trouver la plus nette (la photo d'un lion a souvent un fond flou). */
export const SHARPNESS_GRID = 8

/** Niveaux de gris, avec le calcul exact de Pillow (convert("L"), arrondi en virgule fixe). */
export function toGray(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] =
      ((rgba[p] ?? 0) * 19595 + (rgba[p + 1] ?? 0) * 38470 + (rgba[p + 2] ?? 0) * 7471 + 0x8000) >>> 16
  }
  return gray
}

/**
 * Netteté de la zone la plus nette : variance du laplacien, zone par zone. Une photo floue a
 * un score bas partout ; une photo nette sur fond flou a au moins une zone au score élevé.
 */
export function sharpnessScore(
  gray: Float32Array,
  width: number,
  height: number,
  grid = SHARPNESS_GRID,
): number {
  const lw = width - 2
  const lh = height - 2
  if (lw <= 0 || lh <= 0) return 0
  const tileW = Math.max(1, Math.floor(lw / grid))
  const tileH = Math.max(1, Math.floor(lh / grid))
  let best = 0
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      let sum = 0
      let sumSq = 0
      let count = 0
      const y1 = Math.min(lh, (row + 1) * tileH)
      const x1 = Math.min(lw, (col + 1) * tileW)
      for (let y = row * tileH; y < y1; y++) {
        const center = (y + 1) * width
        for (let x = col * tileW; x < x1; x++) {
          const c = center + x + 1
          const value =
            (gray[c - width] ?? 0) +
            (gray[c + width] ?? 0) +
            (gray[c - 1] ?? 0) +
            (gray[c + 1] ?? 0) -
            4 * (gray[c] ?? 0)
          sum += value
          sumSq += value * value
          count++
        }
      }
      if (count) {
        const mean = sum / count
        best = Math.max(best, sumSq / count - mean * mean)
      }
    }
  }
  return Math.round(best * 10) / 10
}

const sinc = (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x))
const lanczos = (x: number) => (x > -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0)

/** Coefficients de réduction d'une ligne, calculés comme Pillow (filtre Lanczos, rayon 3). */
function coefficients(inSize: number, outSize: number): { start: number; weights: number[] }[] {
  const scale = inSize / outSize
  const filterScale = Math.max(scale, 1)
  const support = 3 * filterScale
  const list: { start: number; weights: number[] }[] = []
  for (let out = 0; out < outSize; out++) {
    const center = (out + 0.5) * scale
    const start = Math.max(Math.trunc(center - support + 0.5), 0)
    const stop = Math.min(Math.trunc(center + support + 0.5), inSize)
    const weights: number[] = []
    let total = 0
    for (let x = start; x < stop; x++) {
      const w = lanczos((x - center + 0.5) / filterScale)
      weights.push(w)
      total += w
    }
    list.push({ start, weights: weights.map((w) => (total ? w / total : 0)) })
  }
  return list
}

const clamp8 = (value: number) => Math.min(255, Math.max(0, Math.round(value)))

/**
 * Réduit une image en niveaux de gris comme Image.resize(…, LANCZOS) de Pillow : d'abord en
 * largeur, puis en hauteur, en arrondissant à l'entier entre les deux passes.
 */
export function resizeGray(
  gray: Float32Array,
  width: number,
  height: number,
  outW: number,
  outH: number,
): Float32Array {
  const horizontal = new Float32Array(outW * height)
  const cx = coefficients(width, outW)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < outW; x++) {
      const { start, weights } = cx[x] as { start: number; weights: number[] }
      let sum = 0
      for (let k = 0; k < weights.length; k++) sum += (gray[y * width + start + k] ?? 0) * (weights[k] ?? 0)
      horizontal[y * outW + x] = clamp8(sum)
    }
  }
  const out = new Float32Array(outW * outH)
  const cy = coefficients(height, outH)
  for (let y = 0; y < outH; y++) {
    const { start, weights } = cy[y] as { start: number; weights: number[] }
    for (let x = 0; x < outW; x++) {
      let sum = 0
      for (let k = 0; k < weights.length; k++)
        sum += (horizontal[(start + k) * outW + x] ?? 0) * (weights[k] ?? 0)
      out[y * outW + x] = clamp8(sum)
    }
  }
  return out
}

/**
 * Empreinte visuelle (« dHash ») sur 64 bits, comme le script : l'image réduite à 9 × 8 pixels
 * (même réduction que Pillow), puis un bit par pixel : plus clair que son voisin de gauche, ou
 * non. Deux photos presque identiques ont des empreintes qui ne diffèrent que de quelques bits.
 */
export function visualHash(gray: Float32Array, width: number, height: number): string {
  const cells = resizeGray(gray, width, height, 9, 8)
  let value = 0n
  for (let row = 0; row < 8; row++) {
    for (let col = 1; col < 9; col++) {
      value = (value << 1n) | ((cells[row * 9 + col] ?? 0) > (cells[row * 9 + col - 1] ?? 0) ? 1n : 0n)
    }
  }
  return value.toString(16).padStart(16, '0')
}

/** Nombre de bits différents entre deux empreintes visuelles. */
export function hashDistance(a: string, b: string): number {
  let diff = BigInt(`0x${a}`) ^ BigInt(`0x${b}`)
  let count = 0
  while (diff) {
    count += Number(diff & 1n)
    diff >>= 1n
  }
  return count
}

/** Taille qui tient dans un carré de `side` px, sans jamais agrandir (comme thumbnail de Pillow). */
export function fitInside(width: number, height: number, side: number): [number, number] {
  const scale = Math.min(1, side / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}
