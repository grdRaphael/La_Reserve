/**
 * Les raccourcis clavier de l'écran de tri (ticket n°31, version ordinateur). Une seule liste
 * sert à la fois au clavier et à la fenêtre d'aide (touche « ? »), pour qu'elles ne se
 * contredisent jamais.
 */

import type { SwipeAction } from './swipe'

export type SortCommand =
  | { type: 'swipe'; action: SwipeAction }
  | { type: 'card'; index: number }
  | { type: 'undo' }
  | { type: 'help' }
  | { type: 'search' }
  | { type: 'wheel' }
  | { type: 'dial'; direction: -1 | 1 }
  | { type: 'tool' }
  | { type: 'zoom' }
  | { type: 'close' }

/** Ce que le clavier a pressé : la touche et les modificateurs qui comptent. */
export type KeyPress = {
  key: string
  /** La touche physique (« Digit1 »…) : sur un clavier AZERTY, la touche 1 donne « & ». */
  code?: string
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
}

const SWIPES: Record<string, SwipeAction> = {
  ArrowLeft: 'reject',
  Backspace: 'reject',
  ArrowRight: 'keep',
  Enter: 'keep',
  ArrowUp: 'both',
  ArrowDown: 'later',
  e: 'expo',
  i: 'insta',
  c: 'love',
  // L'ancienne touche du coup de cœur, gardée pour qui l'a déjà prise en main.
  w: 'love',
}

/**
 * Le chiffre 1 à 9 d'une touche, avec ou sans Maj : sur un clavier français (AZERTY), la rangée
 * du haut donne « & é " ' ( » sans Maj ; on lit alors la touche physique. Null sinon.
 */
export function digitOf(press: KeyPress): number | null {
  if (/^[1-9]$/.test(press.key)) return Number(press.key)
  const physical = /^(?:Digit|Numpad)([1-9])$/.exec(press.code ?? '')
  return physical ? Number(physical[1]) : null
}

/** La commande d'une touche sur l'écran de tri, ou null si la touche n'y fait rien. */
export function sortCommand(press: KeyPress): SortCommand | null {
  const key = press.key.length === 1 ? press.key.toLowerCase() : press.key
  // AltGr (Ctrl + Alt sous Windows) sert à taper [ et ] sur un clavier français : ce n'est
  // pas un raccourci du navigateur.
  const altGr = press.ctrlKey && press.altKey
  if ((press.metaKey || press.ctrlKey) && !altGr) return key === 'z' ? { type: 'undo' } : null
  // Alt + lettre reste au système ; Alt + Maj + ( donne « [ » sur un Mac français.
  if (press.altKey && /^[a-z0-9]$/.test(key)) return null
  const action = SWIPES[key]
  if (action) return { type: 'swipe', action }
  const digit = press.altKey ? null : digitOf(press)
  if (digit !== null) return { type: 'card', index: digit - 1 }
  switch (key) {
    case '?':
      return { type: 'help' }
    case '/':
      return { type: 'search' }
    case 't':
      return { type: 'wheel' }
    case '[':
      return { type: 'dial', direction: -1 }
    case ']':
      return { type: 'dial', direction: 1 }
    case 'Tab':
      return { type: 'tool' }
    case ' ':
      return { type: 'zoom' }
    case 'Escape':
      return { type: 'close' }
    default:
      return null
  }
}

export type ShortcutGroup = { title: string; items: { keys: string[]; label: string }[] }

/** La fenêtre d'aide : les mêmes touches, rangées par moment du tri. */
export const SHORTCUT_HELP: ShortcutGroup[] = [
  {
    title: 'Décider',
    items: [
      { keys: ['→', 'Entrée'], label: 'Garder' },
      { keys: ['C'], label: 'Coup de cœur' },
      { keys: ['←', '⌫'], label: 'Écarter' },
      { keys: ['↑'], label: 'Vers le haut : Waouh, ou Expo et Insta (réglages)' },
      { keys: ['E'], label: 'Expo seulement' },
      { keys: ['I'], label: 'Insta seulement' },
      { keys: ['↓'], label: 'Plus tard' },
    ],
  },
  {
    title: 'Taguer',
    items: [
      { keys: ['1', '…', '9'], label: 'Jouer une carte' },
      { keys: ['/'], label: 'Chercher un tag' },
      { keys: ['T'], label: 'Ouvrir l’éventail (flèches, puis Entrée)' },
    ],
  },
  {
    title: 'Régler la photo',
    items: [
      { keys: ['[', ']'], label: 'Tourner la bague (ou la molette)' },
      { keys: ['Tab'], label: 'Changer d’outil' },
      { keys: ['Espace'], label: 'Agrandir la photo' },
    ],
  },
  {
    title: 'Et aussi',
    items: [
      { keys: ['⌘', 'Z'], label: 'Annuler (Ctrl + Z sur PC)' },
      { keys: ['?'], label: 'Cette aide' },
      { keys: ['Échap'], label: 'Fermer, revenir' },
    ],
  },
]

/** Le rappel en bas de l'écran : l'essentiel, en une ligne. */
export const SHORTCUT_STRIP: { keys: string; label: string }[] = [
  { keys: '←', label: 'écarter' },
  { keys: '→', label: 'garder' },
  { keys: 'C', label: 'coup de cœur' },
  { keys: '↑', label: 'vers le haut' },
  { keys: '↓', label: 'plus tard' },
  { keys: '1–9', label: 'cartes' },
  { keys: '/', label: 'chercher' },
  { keys: '?', label: 'aide' },
]
