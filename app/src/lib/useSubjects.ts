import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProgressResponse, TagDto } from '../../shared/api'
import { apiGet, getTags } from './api'
import type { SubjectOption } from './subjectSuggestions'

const RECENT_KEY = 'reserve:recent-subjects'
const RECENT_QUICK_KEY = 'reserve:recent-quick-tags'
const RECENT_MAX = 12

function readList(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Met les identifiants en tête de la liste des récents, et la garde sur le téléphone. */
function pushRecent(key: string, previous: string[], ids: string[]): string[] {
  const next = [...ids, ...previous.filter((id) => !ids.includes(id))].slice(0, RECENT_MAX)
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    // stockage indisponible : les récents restent en mémoire
  }
  return next
}

/**
 * Les tags proposables et ce qu'on sait de ses habitudes : sujets et tags rapides récents
 * (gardés sur le téléphone), nombre de photos par sujet, sujets déjà choisis par rafale.
 */
export function useSubjects() {
  const [subjects, setSubjects] = useState<SubjectOption[]>([])
  /** Tags rapides (défauts, ambiances, libres) : ticket n°23. */
  const [quickTags, setQuickTags] = useState<TagDto[]>([])
  const [recentQuick, setRecentQuick] = useState<string[]>(() => readList(RECENT_QUICK_KEY))
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [recent, setRecent] = useState<string[]>(() => readList(RECENT_KEY))
  const bursts = useRef(new Map<string, string[]>())

  useEffect(() => {
    getTags()
      .then(({ tags }) => {
        setSubjects(tags.filter((tag) => tag.kind === 'subject'))
        setQuickTags(tags.filter((tag) => tag.kind !== 'subject'))
      })
      .catch(() => setSubjects([]))
    apiGet<ProgressResponse>('/api/progress')
      .then((progress) => setCounts(Object.fromEntries(progress.subjects.map((s) => [s.tagId, s.count]))))
      .catch(() => setCounts({}))
  }, [])

  /** Après chaque photo : on retient ses sujets (récents, compteurs, rafale). */
  const remember = useCallback((subjectIds: string[], burstId: string | null) => {
    if (subjectIds.length === 0) return
    setRecent((previous) => pushRecent(RECENT_KEY, previous, subjectIds))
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

  /** Après chaque photo : ses tags rapides passent en tête des récents. */
  const rememberQuick = useCallback((tagIds: string[]) => {
    if (tagIds.length > 0) setRecentQuick((previous) => pushRecent(RECENT_QUICK_KEY, previous, tagIds))
  }, [])

  /** Un tag rapide créé pendant le tri rejoint aussitôt la liste. */
  const addQuickTag = useCallback((created: TagDto) => {
    setQuickTags((previous) =>
      previous.some((t) => t.id === created.id) ? previous : [...previous, created],
    )
  }, [])

  return {
    subjects,
    counts,
    recent,
    remember,
    subjectsOfBurst,
    addSubject,
    quickTags,
    recentQuick,
    rememberQuick,
    addQuickTag,
  }
}
