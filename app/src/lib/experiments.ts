import { useSyncExternalStore } from 'react'
import { type ExperimentFlags, type ExperimentId, NO_EXPERIMENTS } from '../../shared/experiments'
import type { MeResponse } from '../../shared/me'
import { apiGet, apiSend } from './api'

/**
 * Les expérimentations (demande du 18/12) : la section des réglages et ses deux interrupteurs.
 * Le serveur dit qui y a droit (/api/me) ; pour tout autre compte, rien ne change, pas même
 * l'attribut du thème. Les choix d'un compte sont sur le serveur (et recopiés sur l'appareil pour
 * s'afficher tout de suite) ; ceux de la démonstration restent sur l'appareil.
 */
/** Le fond du jeu dans la palette du Refuge (barre d'état et bords de l'écran). */
export const REFUGE_LILAC = '#eccbed'

type State = { allowed: boolean; flags: ExperimentFlags }

const OFF: State = { allowed: false, flags: NO_EXPERIMENTS }
let state: State = OFF
/** Le compte dont ce sont les choix (« démo » en démonstration), et s'ils vont au serveur. */
let owner: string | null = null
let remote = false
const listeners = new Set<() => void>()

const storageKey = (who: string) => `reserve.experiments.${who}`

function readLocal(who: string): ExperimentFlags {
  try {
    const raw = localStorage.getItem(storageKey(who))
    return raw ? { ...NO_EXPERIMENTS, ...(JSON.parse(raw) as Partial<ExperimentFlags>) } : NO_EXPERIMENTS
  } catch {
    return NO_EXPERIMENTS
  }
}

function writeLocal(who: string, flags: ExperimentFlags) {
  try {
    localStorage.setItem(storageKey(who), JSON.stringify(flags))
  } catch {
    // stockage indisponible : le choix reste en mémoire
  }
}

/** Le thème du Refuge sur la racine : seulement si le compte y a droit et l'a allumé. */
function applyTheme() {
  const root = document.documentElement
  if (state.allowed && state.flags.refuge) root.dataset.theme = 'refuge'
  else delete root.dataset.theme
}

function update(next: State) {
  state = next
  applyTheme()
  for (const listener of listeners) listener()
}

/** Au lancement, d'après /api/me. */
export function startExperiments(me: MeResponse) {
  if (!me.experiments) {
    owner = null
    update(OFF)
    return
  }
  const who = me.username ?? 'démo'
  owner = who
  remote = !me.demo
  update({ allowed: true, flags: readLocal(who) })
  if (!remote) return
  apiGet<ExperimentFlags>('/api/experiments')
    .then((flags) => {
      if (owner !== who) return
      writeLocal(who, flags)
      update({ allowed: true, flags })
    })
    .catch(() => {})
}

/** À la déconnexion : tout redevient comme avant, pour le compte suivant. */
export function stopExperiments() {
  owner = null
  update(OFF)
}

export function setExperiment(id: ExperimentId, on: boolean) {
  if (!state.allowed || !owner) return
  const flags = { ...state.flags, [id]: on }
  writeLocal(owner, flags)
  update({ allowed: true, flags })
  if (remote) void apiSend('PUT', '/api/experiments', flags).catch(() => {})
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useExperiments(): State {
  return useSyncExternalStore(subscribe, () => state)
}

/** Une expérimentation allumée (et permise) : le thème, ou le tri simplifié. */
export function useExperiment(id: ExperimentId): boolean {
  const { allowed, flags } = useExperiments()
  return allowed && flags[id]
}
