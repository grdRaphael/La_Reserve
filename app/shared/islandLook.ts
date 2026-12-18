import { z } from 'zod'

/**
 * L'apparence de l'accueil des îles (demande du 18/12, « Ciels de la pousse »), réglée dans le
 * compte admin seulement : le ciel, les rochers qui flottent autour, la taille de chaque île et
 * les animations du décor. Les illustrations ne changent pas : tout se joue autour d'elles.
 */
export const ISLAND_SKIES = ['original', 'azur', 'archipel', 'lilas'] as const
export type IslandSky = (typeof ISLAND_SKIES)[number]

export const ISLAND_ROCKS = ['none', 'few', 'many'] as const
export type IslandRocks = (typeof ISLAND_ROCKS)[number]

/** Les îles, dans l'ordre de l'accueil. */
export const ISLAND_IDS = ['pousse', 'ombre', 'baobab', 'rives', 'refuge'] as const
export type IslandId = (typeof ISLAND_IDS)[number]

/**
 * La taille d'une île, en pourcentage de sa taille conseillée : les petites tiennent entre le titre
 * et les boutons, les grandes (niveau 3 et ultime) prennent toute la largeur de l'écran.
 */
export const ISLAND_SIZE_MIN = 70
export const ISLAND_SIZE_MAX = 170

const size = (fallback: number) =>
  z.number().int().min(ISLAND_SIZE_MIN).max(ISLAND_SIZE_MAX).default(fallback)

export const islandSizes = z.object({
  pousse: size(100),
  ombre: size(100),
  baobab: size(100),
  rives: size(100),
  refuge: size(100),
})
export type IslandSizes = z.infer<typeof islandSizes>

export const islandLook = z.object({
  sky: z.enum(ISLAND_SKIES).default('archipel'),
  rocks: z.enum(ISLAND_ROCKS).default('few'),
  sizes: islandSizes.prefault({}),
  decor: z.boolean().default(true),
})
export type IslandLook = z.infer<typeof islandLook>

export const DEFAULT_ISLAND_LOOK: IslandLook = islandLook.parse({})
