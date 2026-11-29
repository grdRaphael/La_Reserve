import { useCallback, useState } from 'react'
import {
  countPhoto,
  type SessionGoal,
  type SessionPhoto,
  type SortSession,
  startSession,
  uncountPhoto,
} from './session'

const SESSION_KEY = 'reserve:session'
const GOAL_KEY = 'reserve:session-goal'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // stockage indisponible : la partie reste en mémoire
  }
}

/** La partie en cours (ticket n°29), gardée sur le téléphone pour la reprendre plus tard. */
export function useSortSession() {
  const [session, setSession] = useState<SortSession | null>(() => read(SESSION_KEY, null))
  const [lastGoal, setLastGoal] = useState<SessionGoal>(() => read<SessionGoal>(GOAL_KEY, 20))

  const update = useCallback((next: SortSession | null) => {
    write(SESSION_KEY, next)
    setSession(next)
  }, [])

  const start = useCallback(
    (goal: SessionGoal, tokens: number) => {
      write(GOAL_KEY, goal)
      setLastGoal(goal)
      update(startSession(goal, tokens))
    },
    [update],
  )

  const count = useCallback(
    (photo: SessionPhoto) =>
      setSession((current) => {
        if (!current) return current
        const next = countPhoto(current, photo)
        write(SESSION_KEY, next)
        return next
      }),
    [],
  )

  const uncount = useCallback(
    (photo: SessionPhoto) =>
      setSession((current) => {
        if (!current) return current
        const next = uncountPhoto(current, photo)
        write(SESSION_KEY, next)
        return next
      }),
    [],
  )

  return { session, lastGoal, start, count, uncount }
}
