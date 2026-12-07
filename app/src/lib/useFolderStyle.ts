import { useSyncExternalStore } from 'react'
import { DEFAULT_FOLDER_STYLE, FOLDER_STYLES, type FolderStyleId } from './wheelStyles'

/** L’aspect des dossiers de la roue (retour du 07/12), gardé sur cet appareil. */
const KEY = 'reserve:folder-style'
const listeners = new Set<() => void>()

function read(): FolderStyleId {
  try {
    const value = localStorage.getItem(KEY)
    return FOLDER_STYLES.find((style) => style.id === value)?.id ?? DEFAULT_FOLDER_STYLE
  } catch {
    return DEFAULT_FOLDER_STYLE
  }
}

let current = read()

export function setFolderStyle(style: FolderStyleId) {
  current = style
  try {
    localStorage.setItem(KEY, style)
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function useFolderStyle(): FolderStyleId {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => DEFAULT_FOLDER_STYLE,
  )
}
