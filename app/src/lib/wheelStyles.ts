import { FAN_ITEM, FAN_RADIUS, type Offset } from './wheel'

/**
 * Les styles de roue à essayer (retour du 06/12 : « mettre toutes les sortes de roues
 * possibles, et dans un menu de réglage, je peux sélectionner celle que j'ai envie »).
 * Après essai, on garde les trois styles maison (l'éventail, en verre, en anneau) ; ceux
 * des bibliothèques Pie Menu et ray-menu ont été retirés le 06/12.
 */
export type WheelStyleId = 'fan' | 'glass' | 'ring' | 'arc' | 'arc-glass'

export const WHEEL_STYLES: readonly {
  id: WheelStyleId
  label: string
  hint: string
}[] = [
  { id: 'fan', label: 'Éventail', hint: 'Les bulles s’ouvrent à côté du pouce, rien ne se cache dessous.' },
  {
    id: 'glass',
    label: 'Éventail en verre',
    hint: 'Le même éventail, en bulles de verre teinté qui laissent voir la photo.',
  },
  {
    id: 'ring',
    label: 'Anneau',
    hint: 'Les bulles font tout le tour du doigt, comme une roue de jeu vidéo.',
  },
  {
    id: 'arc',
    label: 'Grand arc',
    hint: 'De grandes bulles sur toute la hauteur de l’écran, côté pouce, les noms écrits à plat. On touche, ou on glisse le long de l’arc.',
  },
  {
    id: 'arc-glass',
    label: 'Grand arc en verre',
    hint: 'Le grand arc, en tuiles de verre biseauté posées sur une plaque de couleur inclinée (les Glass Icons de React Bits).',
  },
]

export const DEFAULT_WHEEL_STYLE: WheelStyleId = 'fan'

/**
 * Les tailles de bulles à essayer (retour du 07/12 : « tester aussi des tailles de bulles un
 * peu plus grandes »). `item` = la place d'une bulle dans l'éventail ; `arc` = le plus grand
 * diamètre et l'écart dans le grand arc, où la hauteur de l'écran limite la taille.
 */
export type BubbleSizeId = 'normal' | 'large' | 'huge'

export const BUBBLE_SIZES = [
  { id: 'normal', label: 'Normales', item: FAN_ITEM, arc: { max: 84, gap: 14 } },
  { id: 'large', label: 'Grandes', item: 66, arc: { max: 96, gap: 8 } },
  { id: 'huge', label: 'Très grandes', item: 78, arc: { max: 108, gap: 4 } },
] as const satisfies readonly {
  id: BubbleSizeId
  label: string
  item: number
  arc: { max: number; gap: number }
}[]

export const DEFAULT_BUBBLE_SIZE: BubbleSizeId = 'large'

/**
 * Les matières de bulles à choisir (retour du 07/12 : « elles sont toutes bien, je les veux
 * toutes »). Chacune est une classe CSS `.ball-<id>`.
 */
export type BallStyleId = 'card' | 'globe' | 'candy' | 'pool' | 'soap'

export const BALL_STYLES: readonly { id: BallStyleId; label: string; hint: string }[] = [
  { id: 'card', label: 'Carte', hint: 'La même matière gaufrée que les cartes' },
  { id: 'globe', label: 'Globe de verre', hint: 'L’icône dans la boule, les reflets devant' },
  { id: 'candy', label: 'Bonbon', hint: 'Couleurs vives et gros reflet' },
  { id: 'pool', label: 'Billard', hint: 'Couleur profonde, petit reflet net' },
  { id: 'soap', label: 'Bulle de savon', hint: 'Transparente, au bord arc-en-ciel' },
]

export const DEFAULT_BALL_STYLE: BallStyleId = 'card'

/**
 * Comment on reconnaît un dossier d'un tag (retour du 07/12 : le carré arrondi ne plaisait pas,
 * « chercher des idées sur internet pour que ça reste esthétique »). La bulle reste ronde.
 */
export type FolderStyleId = 'pile' | 'planet' | 'moons' | 'ring'

export const FOLDER_STYLES: readonly { id: FolderStyleId; label: string; hint: string }[] = [
  { id: 'pile', label: 'Pile', hint: 'D’autres bulles dépassent derrière' },
  { id: 'planet', label: 'Planète', hint: 'Un anneau penché, comme Saturne' },
  { id: 'moons', label: 'Petites bulles', hint: 'Trois petites bulles montrent ce qu’il y a dedans' },
  { id: 'ring', label: 'Anneau', hint: 'Un cercle autour, un trait par bulle rangée dedans' },
]

export const DEFAULT_FOLDER_STYLE: FolderStyleId = 'pile'

export function isWheelStyle(value: unknown): value is WheelStyleId {
  return WHEEL_STYLES.some((style) => style.id === value)
}

/**
 * L'anneau : les cases font tout le tour du doigt, la première en haut, dans le sens des
 * aiguilles d'une montre. Le cercle grandit avec le nombre de cases pour qu'elles ne se
 * touchent pas.
 */
export function ringLayout(count: number, item: number = FAN_ITEM): Offset[] {
  if (count === 0) return []
  const spacing = item + 14
  const radius = Math.max(FAN_RADIUS - 10, Math.ceil((spacing * count) / (2 * Math.PI)))
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count
    return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius) }
  })
}
