import { useCallback, useEffect, useRef, useState } from 'react'
import type { EventsResponse, ProgressResponse, TagDto } from '../../shared/api'
import { apiGet, getTags } from './api'
import type { SubjectOption } from './subjectSuggestions'
import { isTrashed } from './tagTrash'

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
  /** Les compteurs sont-ils arrivés ? (hors ligne, non) */
  const [counted, setCounted] = useState(false)
  /** Tokens et photos triées en tout, pour l'en-tête et le palier global (ticket n°28). */
  const [tokens, setTokens] = useState(0)
  const [sortedCount, setSortedCount] = useState(0)
  const [recent, setRecent] = useState<string[]>(() => readList(RECENT_KEY))
  const bursts = useRef(new Map<string, string[]>())

  /** Les tags et les compteurs du serveur (hors ligne : on garde ce qu'on a). */
  const refresh = useCallback(() => {
    getTags()
      .then(({ tags }) => {
        const alive = tags.filter((tag) => !isTrashed(tag.id))
        setSubjects(alive.filter((tag) => tag.kind === 'subject'))
        setQuickTags(alive.filter((tag) => tag.kind !== 'subject'))
      })
      .catch(() => {})
    apiGet<ProgressResponse>('/api/progress')
      .then((progress) => {
        setCounts(Object.fromEntries(progress.subjects.map((s) => [s.tagId, s.count])))
        setCounted(true)
        setTokens(progress.tokens)
        setSortedCount(progress.sorted)
      })
      .catch(() => {})
  }, [])

  useEffect(refresh, [refresh])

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
  const addSubject = useCallback((created: SubjectOption) => {
    setSubjects((previous) => (previous.some((s) => s.id === created.id) ? previous : [...previous, created]))
  }, [])

  /** Après chaque photo : ses tags rapides passent en tête des récents. */
  const rememberQuick = useCallback((tagIds: string[]) => {
    if (tagIds.length > 0) setRecentQuick((previous) => pushRecent(RECENT_QUICK_KEY, previous, tagIds))
  }, [])

  /** Un tag rapide créé (ou modifié : nom, icône, couleur) rejoint aussitôt la liste. */
  const addQuickTag = useCallback((created: TagDto) => {
    setQuickTags((previous) =>
      previous.some((t) => t.id === created.id)
        ? previous.map((t) => (t.id === created.id ? created : t))
        : [...previous, created],
    )
  }, [])

  /** Un tag supprimé disparaît aussitôt des listes. */
  const removeTag = useCallback((id: string) => {
    setSubjects((previous) => previous.filter((tag) => tag.id !== id))
    setQuickTags((previous) => previous.filter((tag) => tag.id !== id))
  }, [])

  /** Le serveur a répondu : ses chiffres font foi (tokens, photos triées, sujets touchés). */
  const applyServer = useCallback((response: EventsResponse) => {
    setTokens(response.tokens)
    setSortedCount(response.sortedCount)
    if (response.progress.length > 0) {
      setCounts((previous) => ({
        ...previous,
        ...Object.fromEntries(response.progress.map((s) => [s.tagId, s.count])),
      }))
    }
  }, [])

  return {
    subjects,
    counts,
    counted,
    tokens,
    sortedCount,
    applyServer,
    recent,
    remember,
    subjectsOfBurst,
    addSubject,
    quickTags,
    recentQuick,
    rememberQuick,
    addQuickTag,
    removeTag,
    refresh,
  }
}
