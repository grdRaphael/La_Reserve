import { fluentCandidates } from './fluentEmoji'

/** Si l'icône ne se laisse pas lire (hors ligne…), une de ces couleurs, toujours la même pour elle. */
const FALLBACK = ['#E9A23B', '#E76F51', '#9D7BD8', '#4D908E', '#4C956C', '#FF8FAB', '#8B5E3C', '#5C677D']
const SIZE = 24

const known = new Map<string, Promise<string>>()

function fallback(emoji: string): string {
  let hash = 0
  for (const char of emoji) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return FALLBACK[hash % FALLBACK.length] ?? '#9D7BD8'
}

/**
 * La couleur dominante d'une image (pixels RVBA) : les pixels vifs comptent plus que les gris.
 * Ni trop claire ni trop sombre : c'est le fond d'une bulle.
 */
export function dominantColor(pixels: ArrayLike<number>): string | null {
  let total = 0
  const sum = [0, 0, 0]
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    const [r = 0, g = 0, b = 0, alpha = 0] = [pixels[at], pixels[at + 1], pixels[at + 2], pixels[at + 3]]
    if (alpha < 160) continue
    const weight = 0.02 + ((Math.max(r, g, b) - Math.min(r, g, b)) / 255) ** 2
    total += weight
    sum[0] = (sum[0] ?? 0) + r * weight
    sum[1] = (sum[1] ?? 0) + g * weight
    sum[2] = (sum[2] ?? 0) + b * weight
  }
  if (total === 0) return null
  const color = sum.map((value) => value / total)
  const light = color.reduce((a, b) => a + b, 0) / 3
  const wanted = Math.min(165, Math.max(105, light))
  return `#${color
    .map((value) =>
      Math.round(Math.min(255, Math.max(0, value + wanted - light)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

async function read(emoji: string): Promise<string> {
  for (const url of fluentCandidates(emoji)) {
    try {
      // « ?couleur » : l'image déjà gardée par l'app l'est sans droit de lecture des pixels.
      const response = await fetch(`${url}?couleur`)
      if (!response.ok) continue
      const bitmap = await createImageBitmap(await response.blob())
      const canvas = document.createElement('canvas')
      canvas.width = SIZE
      canvas.height = SIZE
      const context = canvas.getContext('2d')
      if (!context) break
      context.drawImage(bitmap, 0, 0, SIZE, SIZE)
      return dominantColor(context.getImageData(0, 0, SIZE, SIZE).data) ?? fallback(emoji)
    } catch {
      // image introuvable ou illisible : on essaie le nom suivant
    }
  }
  return fallback(emoji)
}

/** La couleur d'une bulle, tirée de son icône (retour du 07/12 : plus de couleur à choisir). */
export function iconColor(emoji: string): Promise<string> {
  let color = known.get(emoji)
  if (!color) {
    color = read(emoji)
    known.set(emoji, color)
  }
  return color
}
