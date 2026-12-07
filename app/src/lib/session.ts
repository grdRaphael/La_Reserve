/**
 * Sessions courtes (ticket n°29) : « Une petite partie de 20 photos ? ». Une partie compte
 * les photos traitées et garde de quoi faire un petit bilan, sans jamais pousser à continuer.
 */

/** Objectifs proposés ; `null` = sans limite. */
export type SessionGoal = number | null
export const SESSION_GOALS: readonly SessionGoal[] = [10, 20, 50, null]

/** Les parties possibles avec ce qu'il reste à trier (tant qu'on ne le sait pas : toutes). */
export function goalsFor(remaining: number): SessionGoal[] {
  return SESSION_GOALS.filter((goal) => goal === null || remaining <= 0 || goal < remaining)
}

/** Après 6 h sans trier, la partie est considérée comme finie : on en propose une nouvelle. */
export const SESSION_IDLE_MS = 6 * 60 * 60 * 1000

export type SortSession = {
  goal: SessionGoal
  /** Photos traitées pendant la partie (triées ou écartées). */
  done: number
  rejected: number
  waouh: number
  /** Nombre de photos par sujet pendant la partie. */
  subjects: Record<string, number>
  tokensAtStart: number
  startedAt: number
  lastActiveAt: number
}

export function startSession(goal: SessionGoal, tokens: number, now = Date.now()): SortSession {
  return {
    goal,
    done: 0,
    rejected: 0,
    waouh: 0,
    subjects: {},
    tokensAtStart: tokens,
    startedAt: now,
    lastActiveAt: now,
  }
}

export type SessionPhoto = { rejected: boolean; love: number | null; subjectIds: string[] }

/** Une photo de plus dans la partie. */
export function countPhoto(session: SortSession, photo: SessionPhoto, now = Date.now()): SortSession {
  const subjects = { ...session.subjects }
  if (!photo.rejected) for (const id of photo.subjectIds) subjects[id] = (subjects[id] ?? 0) + 1
  return {
    ...session,
    done: session.done + 1,
    rejected: session.rejected + (photo.rejected ? 1 : 0),
    waouh: session.waouh + (!photo.rejected && photo.love === 4 ? 1 : 0),
    subjects,
    lastActiveAt: now,
  }
}

/** Une photo annulée (ticket n°22) ne compte plus dans la partie. */
export function uncountPhoto(session: SortSession, photo: SessionPhoto, now = Date.now()): SortSession {
  const subjects = { ...session.subjects }
  if (!photo.rejected) {
    for (const id of photo.subjectIds) {
      const left = (subjects[id] ?? 0) - 1
      if (left > 0) subjects[id] = left
      else delete subjects[id]
    }
  }
  return {
    ...session,
    done: Math.max(0, session.done - 1),
    rejected: Math.max(0, session.rejected - (photo.rejected ? 1 : 0)),
    waouh: Math.max(0, session.waouh - (!photo.rejected && photo.love === 4 ? 1 : 0)),
    subjects,
    lastActiveAt: now,
  }
}

/** L'objectif de la partie est atteint. */
export function isFinished(session: SortSession): boolean {
  return session.goal !== null && session.done >= session.goal
}

/** La partie est-elle encore en cours (ni finie, ni abandonnée depuis des heures) ? */
export function isActive(session: SortSession | null, now = Date.now()): session is SortSession {
  return session !== null && !isFinished(session) && now - session.lastActiveAt < SESSION_IDLE_MS
}

/** Les sujets les plus présents de la partie, du plus fréquent au moins fréquent. */
export function topSubjects(session: SortSession, limit = 3): [string, number][] {
  return Object.entries(session.subjects)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
}
