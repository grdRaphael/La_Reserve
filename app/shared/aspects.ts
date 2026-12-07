/**
 * Les aspects photo qu'on règle avec la bague (tickets n°61 et n°62, retour du 07/12) : la
 * mise au point d'abord, puis le cadrage, le regard, l'action, la lumière et le fond. Le bouton
 * appareil photo passe d'un outil à l'autre ; chaque outil a son habillage (bague de mise au
 * point, bague de zoom…), mais se tourne de la même façon.
 *
 * La mise au point remplit la netteté de la photo (3 Nette, 2 Flou joli, 1 Flou raté). Les
 * autres aspects sont des tags « ambiance » masqués (ils n'encombrent ni la roue ni « Mes tags »),
 * créés par le serveur la première fois qu'on s'en sert : aucune migration de la base.
 */

export type AspectSkin = 'focus' | 'zoom' | 'aperture' | 'light'

export type AspectStop = {
  /** Le tag posé (null : rien de précisé, la position de départ). */
  tagId: string | null
  label: string
  /** Gravure de l'échelle, comme les focales d'une bague de zoom (facultatif). */
  mark?: string
}

export type AspectTool = {
  id: string
  label: string
  emoji: string
  skin: AspectSkin
  stops: AspectStop[]
}

/** Tags des aspects : « aspect-cadrage-gros-plan-tete »… */
export const ASPECT_TAG_PREFIX = 'aspect-'

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function tool(
  id: string,
  label: string,
  emoji: string,
  skin: AspectSkin,
  values: (string | [string, string])[],
): AspectTool {
  return {
    id,
    label,
    emoji,
    skin,
    stops: [
      { tagId: null, label: '—' },
      ...values.map((value) => {
        const [name, mark] = typeof value === 'string' ? [value, undefined] : value
        return { tagId: `${ASPECT_TAG_PREFIX}${id}-${slug(name)}`, label: name, ...(mark && { mark }) }
      }),
    ],
  }
}

/** La mise au point : elle remplit la netteté (pas un tag). */
export const FOCUS_TOOL: AspectTool = {
  id: 'nettete',
  label: 'Mise au point',
  emoji: '🎯',
  skin: 'focus',
  stops: [
    { tagId: null, label: 'Net' },
    { tagId: null, label: 'Flou joli' },
    { tagId: null, label: 'Flou raté' },
  ],
}

/** Netteté de chaque cran de la mise au point. */
export const FOCUS_SHARPNESS = [3, 2, 1] as const

export const ASPECT_TOOLS: AspectTool[] = [
  FOCUS_TOOL,
  // La bague de zoom : du grand angle au téléobjectif.
  tool('cadrage', 'Cadrage', '🔭', 'zoom', [
    ['Plan large', '24'],
    ['Portrait', '70'],
    ['Gros plan tête', '200'],
  ]),
  tool('regard', 'Regard', '👁️', 'aperture', ['Vers l’objectif', 'De profil', 'Yeux fermés']),
  tool('action', 'Action', '🏃', 'aperture', ['Au repos', 'En mouvement', 'En pleine action']),
  // La lumière : une bague teintée, du froid au doré.
  tool('lumiere', 'Lumière', '🌅', 'light', ['Douce', 'Dorée', 'Contre-jour']),
  tool('fond', 'Fond', '🌿', 'aperture', ['Propre', 'Chargé']),
]

/** Tous les tags d'aspects, avec leur nom complet (« Cadrage : Gros plan tête »). */
export const ASPECT_TAGS: { id: string; label: string }[] = ASPECT_TOOLS.flatMap((item) =>
  item.stops.flatMap((stop) =>
    stop.tagId ? [{ id: stop.tagId, label: `${item.label} : ${stop.label}` }] : [],
  ),
)

export function isAspectTag(tagId: string): boolean {
  return tagId.startsWith(ASPECT_TAG_PREFIX)
}

/** L'outil dont un tag d'aspect fait partie. */
export function aspectToolOf(tagId: string): AspectTool | undefined {
  return ASPECT_TOOLS.find((item) => item.stops.some((stop) => stop.tagId === tagId))
}

/** Le cran de la bague pour une valeur : netteté pour la mise au point, tag pour les autres. */
export function stopIndex(
  item: AspectTool,
  value: { sharpness: number | null; tagId: string | null },
): number {
  if (item.id === FOCUS_TOOL.id) {
    const index = FOCUS_SHARPNESS.indexOf((value.sharpness ?? 3) as 3 | 2 | 1)
    return index === -1 ? 0 : index
  }
  const index = item.stops.findIndex((stop) => stop.tagId === value.tagId)
  return index === -1 ? 0 : index
}
