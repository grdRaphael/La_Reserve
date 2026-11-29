/**
 * Règles qui proposent les usages d'une photo (ticket n°4, à valider avec elle).
 * Partagées par l'app (proposition en direct) et le serveur (recalcul si les règles changent).
 */
import { USAGES, type Usage } from './constants'

export type UsageInput = {
  /** Coup de cœur : 4 Waouh, 3 Belle, 2 Bof, 1 Nulle (vide si pas encore choisi). */
  love: number | null
  /** Netteté : 3 Nette, 2 Légèrement floue, 1 Floue (vide si pas encore choisie). */
  sharpness: number | null
  /** Dimensions de l'original, en pixels. */
  width: number
  height: number
  /** Un tag « défaut » (barrière, reflet…) : pas d'Expo, sauf choix à la main (ticket n°21). */
  hasDefect?: boolean
}

/** A3 à 300 dpi : 3 508 × 4 961 px. Format par défaut tant que l'expo n'est pas définie (ticket n°50). */
export const PRINT_FORMAT = { label: 'A3', shortSide: 3508, longSide: 4961 } as const
/** Largeur minimale d'une photo Instagram. */
export const INSTAGRAM_MIN_SIDE = 1080

export const USAGE_LABELS: Record<Usage, { label: string; emoji: string }> = {
  expo: { label: 'Expo', emoji: '🖼️' },
  insta: { label: 'Insta', emoji: '📱' },
  archive: { label: 'Archive', emoji: '🗂️' },
}

export function printable(width: number, height: number): boolean {
  const short = Math.min(width, height)
  const long = Math.max(width, height)
  return short >= PRINT_FORMAT.shortSide && long >= PRINT_FORMAT.longSide
}

/** Usages proposés par les règles. */
export function suggestUsages({
  love,
  sharpness,
  width,
  height,
  hasDefect = false,
}: UsageInput): Record<Usage, boolean> {
  const liked = love !== null && love >= 3
  return {
    expo: liked && sharpness === 3 && printable(width, height) && !hasDefect,
    insta: liked && sharpness !== null && sharpness >= 2 && Math.min(width, height) >= INSTAGRAM_MIN_SIDE,
    archive: love === null || love >= 2,
  }
}

/** Usages finaux : ceux des règles, sauf ceux qu'elle a changés à la main. */
export function resolveUsages(
  suggested: Record<Usage, boolean>,
  overrides: Partial<Record<Usage, boolean>>,
): { usage: Usage; enabled: boolean; forced: boolean }[] {
  return USAGES.map((usage) => {
    const forced = overrides[usage] !== undefined
    return { usage, enabled: overrides[usage] ?? suggested[usage], forced }
  })
}
