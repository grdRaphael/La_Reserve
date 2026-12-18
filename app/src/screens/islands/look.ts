import { useSyncExternalStore } from 'react'
import { DEFAULT_ISLAND_LOOK, type IslandLook, islandLook } from '../../../shared/islandLook'
import { apiGet, apiSend } from '../../lib/api'

/**
 * L'apparence de l'accueil des îles (demande du 18/12) : recopiée sur l'appareil pour s'afficher
 * tout de suite, et gardée sur le compte pour suivre l'admin de l'iPhone à l'ordinateur.
 * Les réglages qui bougent vite (le curseur de taille) partent au serveur une fois posés.
 */
const STORAGE_KEY = 'reserve.islandLook'
const SAVE_DELAY = 700

function readLocal(): IslandLook {
  try {
    const parsed = islandLook.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
    return parsed.success ? parsed.data : DEFAULT_ISLAND_LOOK
  } catch {
    return DEFAULT_ISLAND_LOOK
  }
}

function writeLocal(look: IslandLook) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(look))
  } catch {
    // stockage indisponible : le choix reste en mémoire
  }
}

let state: IslandLook = readLocal()
let loaded = false
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function update(next: IslandLook) {
  state = next
  for (const listener of listeners) listener()
}

/** Une fois par lancement : le choix gardé sur le compte remplace la copie de l'appareil. */
export function loadIslandLook() {
  if (loaded) return
  loaded = true
  apiGet<IslandLook>('/api/islands/look')
    .then((look) => {
      if (timer) return // un réglage vient d'être touché : il gagne
      writeLocal(look)
      update(look)
    })
    .catch(() => {
      loaded = false
    })
}

export function setIslandLook(change: Partial<IslandLook>) {
  const next = { ...state, ...change }
  writeLocal(next)
  update(next)
  clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    void apiSend('PUT', '/api/islands/look', state).catch(() => {})
  }, SAVE_DELAY)
}

export function resetIslandLook() {
  setIslandLook(DEFAULT_ISLAND_LOOK)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useIslandLook(): IslandLook {
  return useSyncExternalStore(subscribe, () => state)
}
