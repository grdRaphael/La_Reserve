import { FAN_ITEM, FAN_RADIUS, type Offset } from './wheel'

/**
 * Les styles de roue à essayer (retour du 06/12 : « mettre toutes les sortes de roues
 * possibles, et dans un menu de réglage, je peux sélectionner celle que j'ai envie »).
 * Après essai, on garde les trois styles maison (l'éventail, en verre, en anneau) ; ceux
 * des bibliothèques Pie Menu et ray-menu ont été retirés le 06/12.
 */
export type WheelStyleId = 'fan' | 'glass' | 'ring' | 'arc' | 'arc-glass' | 'option'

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
  {
    id: 'option',
    label: 'Molette',
    hint: 'Une liste courbe qu’on fait tourner du pouce, celle du milieu en avant (l’Option Wheel de React Bits). On touche une case pour la choisir.',
  },
]

export const DEFAULT_WHEEL_STYLE: WheelStyleId = 'fan'

export function isWheelStyle(value: unknown): value is WheelStyleId {
  return WHEEL_STYLES.some((style) => style.id === value)
}

/**
 * L'anneau : les cases font tout le tour du doigt, la première en haut, dans le sens des
 * aiguilles d'une montre. Le cercle grandit avec le nombre de cases pour qu'elles ne se
 * touchent pas.
 */
export function ringLayout(count: number): Offset[] {
  if (count === 0) return []
  const spacing = FAN_ITEM + 14
  const radius = Math.max(FAN_RADIUS - 10, Math.ceil((spacing * count) / (2 * Math.PI)))
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count
    return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius) }
  })
}
