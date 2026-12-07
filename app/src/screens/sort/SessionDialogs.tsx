import { goalsFor, type SessionGoal, type SortSession, topSubjects } from '../../lib/session'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { Emoji } from '../../ui/Emoji'

/** « Une petite partie ? » (ticket n°29) : 10, 20, 50 photos, ou sans limite. */
export function SessionStart({
  lastGoal,
  remaining,
  onStart,
  onClose,
}: {
  lastGoal: SessionGoal
  remaining: number
  onStart: (goal: SessionGoal) => void
  onClose: () => void
}) {
  const goals = goalsFor(remaining)
  const many = remaining > 1
  return (
    <div className="session-dialog" role="dialog" aria-label="Nouvelle partie">
      <p className="celebration-emoji" aria-hidden="true">
        <Emoji char="🦁" />
      </p>
      <h2>Une petite partie ?</h2>
      <p className="session-sub">
        {remaining > 0 && `${remaining} photo${many ? 's' : ''} t'attend${many ? 'ent' : ''}. `}
        {goals.length > 1 && 'Combien pour cette fois ?'}
      </p>
      <div className="session-goals">
        {goals.map((goal) => (
          <button
            key={String(goal)}
            type="button"
            className={goal === lastGoal || goals.length === 1 ? 'session-goal preferred' : 'session-goal'}
            onClick={() => onStart(goal)}
          >
            {goal !== null ? `${goal} photos` : goals.length > 1 ? 'Sans limite' : "C'est parti"}
          </button>
        ))}
      </div>
      <button type="button" className="sort-link" onClick={onClose}>
        Pas maintenant
      </button>
    </div>
  )
}

/** Fin de partie : un petit bilan, et rien qui pousse à continuer. */
export function SessionEnd({
  session,
  tokens,
  subjects,
  onAgain,
  onHome,
}: {
  session: SortSession
  tokens: number
  subjects: SubjectOption[]
  onAgain: () => void
  onHome: () => void
}) {
  const kept = session.done - session.rejected
  const favourites = topSubjects(session)
    .map(([id, n]) => {
      const subject = subjects.find((s) => s.id === id)
      return subject ? `${subject.emoji ?? ''} ${subject.label} ×${n}` : null
    })
    .filter(Boolean)
  const earned = Math.max(0, tokens - session.tokensAtStart)

  return (
    <div className="session-dialog" role="dialog" aria-label="Partie terminée">
      <p className="celebration-emoji" aria-hidden="true">
        <Emoji char="🎉" />
      </p>
      <h2>Partie terminée !</h2>
      <ul className="session-summary">
        <li>
          {kept} photo{kept > 1 ? 's' : ''} triée{kept > 1 ? 's' : ''}
          {session.rejected > 0 && `, ${session.rejected} écartée${session.rejected > 1 ? 's' : ''}`}
        </li>
        {session.waouh > 0 && (
          <li>
            {session.waouh} coup{session.waouh > 1 ? 's' : ''} de cœur « Waouh » <Emoji char="😍" />
          </li>
        )}
        {favourites.length > 0 && <li>{favourites.join(' · ')}</li>}
        {earned > 0 && (
          <li>
            +{earned} <Emoji char="🪙" />
          </li>
        )}
      </ul>
      <p className="session-sub">Tout est enregistré. Reviens quand tu veux.</p>
      <div className="session-goals">
        <button type="button" className="session-goal" onClick={onHome}>
          Retour à l'accueil
        </button>
        <button type="button" className="session-goal" onClick={onAgain}>
          Encore une partie
        </button>
      </div>
    </div>
  )
}
