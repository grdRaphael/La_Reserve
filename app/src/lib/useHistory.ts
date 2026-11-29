import { useCallback, useState } from 'react'
import { freshHistory, type HistoryEntry, pushHistory, removeFromHistory } from './history'

const KEY = 'reserve:history'

function load(): HistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? freshHistory(parsed as HistoryEntry[]) : []
  } catch {
    return []
  }
}

function save(history: HistoryEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(history))
  } catch {
    // stockage indisponible : l'historique reste en mémoire
  }
}

/** Les 50 dernières photos triées ou écartées, gardées sur le téléphone. */
export function useHistory() {
  const [history, setHistory] = useState<HistoryEntry[]>(load)

  const add = useCallback((entry: HistoryEntry) => {
    setHistory((previous) => {
      const next = pushHistory(previous, entry)
      save(next)
      return next
    })
  }, [])

  const remove = useCallback((photoId: string) => {
    setHistory((previous) => {
      const next = removeFromHistory(previous, photoId)
      save(next)
      return next
    })
  }, [])

  return { history, add, remove }
}
