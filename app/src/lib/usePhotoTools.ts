import { useSyncExternalStore } from 'react'
import { ASPECT_TOOLS, FOCUS_TOOL } from '../../shared/aspects'

/**
 * Les outils de la règle sous la photo (retour du 07/12) : la mise au point et le cadrage par
 * défaut ; les autres (regard, action, lumière, fond) s'ajoutent dans « Ma roue › Photo ».
 * La mise au point reste toujours là : le flou est la demande de départ. Gardé sur l'appareil.
 */
export const DEFAULT_PHOTO_TOOLS = [FOCUS_TOOL.id, 'cadrage']

const TOOLS_KEY = 'reserve:photo-tools'
const SOUND_KEY = 'reserve:dial-sound'
const listeners = new Set<() => void>()

/** Garde les outils connus, dans l'ordre du catalogue, la mise au point en tête. */
export function cleanToolIds(ids: readonly string[]): string[] {
  return ASPECT_TOOLS.filter((tool) => tool.id === FOCUS_TOOL.id || ids.includes(tool.id)).map(
    (tool) => tool.id,
  )
}

type State = { tools: string[]; sound: boolean }

function read(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(TOOLS_KEY) ?? 'null') as unknown
    const tools = Array.isArray(saved)
      ? cleanToolIds(saved.filter((id) => typeof id === 'string'))
      : DEFAULT_PHOTO_TOOLS
    return { tools, sound: localStorage.getItem(SOUND_KEY) !== 'off' }
  } catch {
    return { tools: DEFAULT_PHOTO_TOOLS, sound: true }
  }
}

let current = read()

function save(next: State) {
  current = next
  try {
    localStorage.setItem(TOOLS_KEY, JSON.stringify(next.tools))
    localStorage.setItem(SOUND_KEY, next.sound ? 'on' : 'off')
  } catch {
    // Navigation privée : le choix vaut pour cette visite.
  }
  for (const listener of listeners) listener()
}

export function togglePhotoTool(id: string) {
  const tools = current.tools.includes(id)
    ? current.tools.filter((tool) => tool !== id)
    : [...current.tools, id]
  save({ ...current, tools: cleanToolIds(tools) })
}

export function setDialSound(sound: boolean) {
  save({ ...current, sound })
}

export function usePhotoTools(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => current,
  )
}
