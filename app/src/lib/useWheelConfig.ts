import { useEffect, useSyncExternalStore } from 'react'
import {
  defaultWheelConfig,
  type WheelConfig,
  type WheelConfigResponse,
  wheelConfigSchema,
} from '../../shared/wheelConfig'
import { ApiError, apiGet } from './api'

/**
 * La roue réglée (écran « Ma roue »), partagée par l'écran de tri et l'écran de réglages.
 * Gardée aussi sur le téléphone : la roue s'ouvre tout de suite, même sans réseau. Un
 * changement fait hors ligne part au prochain lancement.
 */
type State = { config: WheelConfig; custom: boolean; pending: boolean; loaded: boolean }

const KEY = 'reserve:wheel-config'

function readLocal(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as {
      config?: unknown
      custom?: boolean
      pending?: boolean
    } | null
    const parsed = wheelConfigSchema.safeParse(saved?.config)
    if (parsed.success) {
      return {
        config: parsed.data,
        custom: saved?.custom ?? true,
        pending: saved?.pending ?? false,
        loaded: false,
      }
    }
  } catch {
    // stockage indisponible ou abîmé : roue de départ
  }
  return { config: defaultWheelConfig(), custom: false, pending: false, loaded: false }
}

let state: State | null = null
const listeners = new Set<() => void>()

function current(): State {
  state ??= readLocal()
  return state
}

function set(next: State) {
  state = next
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ config: next.config, custom: next.custom, pending: next.pending }),
    )
  } catch {
    // stockage indisponible : la roue reste en mémoire
  }
  for (const listener of listeners) listener()
}

async function push(config: WheelConfig) {
  try {
    const res = await fetch('/api/settings/wheel', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config }),
    })
    if (!res.ok) throw new ApiError(res.status)
    // Un autre changement a pu arriver pendant l'envoi : on ne marque envoyé que le bon.
    if (current().config === config) set({ ...current(), pending: false })
  } catch {
    // hors ligne : on réessaiera au prochain lancement
  }
}

let loading: Promise<void> | null = null

function load() {
  loading ??= (async () => {
    const local = current()
    if (local.pending) {
      await push(local.config)
    } else {
      try {
        const remote = await apiGet<WheelConfigResponse>('/api/settings/wheel')
        set({ config: remote.config, custom: remote.custom, pending: false, loaded: true })
        return
      } catch {
        // hors ligne : la roue gardée sur le téléphone
      }
    }
    set({ ...current(), loaded: true })
  })()
  return loading
}

/** Enregistre une nouvelle roue (tout de suite sur le téléphone, puis en ligne). */
export function saveWheelConfig(config: WheelConfig) {
  set({ config, custom: true, pending: true, loaded: true })
  void push(config)
}

/** Revient à la roue de départ. */
export async function resetWheelConfig() {
  set({ config: defaultWheelConfig(), custom: false, pending: false, loaded: true })
  try {
    const res = await fetch('/api/settings/wheel', { method: 'DELETE' })
    if (!res.ok) throw new ApiError(res.status)
  } catch {
    // hors ligne, ou démonstration en lecture seule : la roue de départ reste sur le téléphone
    set({ ...current(), pending: true })
  }
}

export function useWheelConfig(): State {
  useEffect(() => {
    void load()
  }, [])
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, current)
}
