/**
 * Le repère des photos d'une rafale sur la carte à trier (retours du 14/12). Après
 * « Trier » dans le comparateur, les photos gardées arrivent une par une : sans repère, on ne
 * sait plus laquelle est la meilleure, ni distinguer deux photos presque identiques.
 * `ordered` : la meilleure (ou la première gardée) d'abord, puis les autres gardées, dans
 * l'ordre où elles arrivent sur l'écran de tri.
 */
export type BurstMark = { label: string; best: boolean }

export function burstMarks(ordered: { id: string; best: boolean }[]): Record<string, BurstMark> {
  const total = ordered.length
  const marks: Record<string, BurstMark> = {}
  ordered.forEach((photo, index) => {
    const place = total > 1 ? ` · ${index + 1} sur ${total}` : ' de la rafale'
    marks[photo.id] = photo.best
      ? { label: `⭐ La meilleure${place}`, best: true }
      : { label: `Gardée${place}`, best: false }
  })
  return marks
}
