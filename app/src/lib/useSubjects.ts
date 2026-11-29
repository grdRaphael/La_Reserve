import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProgressResponse, TagDto } from '../../shared/api'
import { apiGet, getTags } from './api'
import type { SubjectOption } from './subjectSuggestions'

const RECENT_KEY = 'reserve:recent-subjects'
const RECENT_MAX = 12

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/**
 * Les sujets proposables et ce qu'on sait de ses habitudes : sujets récents (gardés sur le
 * téléphone), nombre de photos par sujet, et sujets déjà choisis pour chaque rafale.
 */
export function useSubjects() {
  const [subjects, setSubjects] = useState<SubjectOption[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [recent, setRecent] = useState<string[]>(readRecent)
  const bursts = useRef(new Map<string, string[]>())

  useEffect(() => {
    getTags()
      .then(({ tags }) => setSubjects(tags.filter((tag) => tag.kind === 'subject')))
      .catch(() => setSubjects([]))
    apiGet<ProgressResponse>('/api/progress')
      .then((progress) => setCounts(Object.fromEntries(progress.subjects.map((s) => [s.tagId, s.count]))))
      .catch(() => setCounts({}))
  }, [])

  /** Après chaque photo : on retient ses sujets (récents, compteurs, rafale). */
  const remember = useCallback((subjectIds: string[], burstId: string | null) => {
    if (subjectIds.length === 0) return
    setRecent((previous) => {
      const next = [...subjectIds, ...previous.filter((id) => !subjectIds.includes(id))].slice(0, RECENT_MAX)
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      } catch {
        // stockage indisponible : les récents restent en mémoire
      }
      return next
    })
    setCounts((previous) => {
      const next = { ...previous }
      for (const id of subjectIds) next[id] = (next[id] ?? 0) + 1
      return next
    })
    if (burstId) bursts.current.set(burstId, subjectIds)
  }, [])

  const subjectsOfBurst = useCallback(
    (burstId: string | null) => (burstId ? (bursts.current.get(burstId) ?? []) : []),
    [],
  )

  /** Un sujet créé pendant le tri rejoint aussitôt la liste. */
  const addSubject = useCallback((created: TagDto) => {
    setSubjects((previous) => (previous.some((s) => s.id === created.id) ? previous : [...previous, created]))
  }, [])

  return { subjects, counts, recent, remember, subjectsOfBurst, addSubject }
}
