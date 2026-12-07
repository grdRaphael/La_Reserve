import { goalsFor, type SessionGoal, type SortSession, topSubjects } from '../../lib/session'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { Emoji } from '../../ui/Emoji'
import { CardFan } from './CardFan'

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
    <div className="session-dialog game-bg" role="dialog" aria-label="Nouvelle partie">
      <p className="celebration-emoji" aria-hidden="true">
        <Emoji char="🦁" />
      </p>
      <h2>Une petite partie ?</h2>
      <p className="session-sub">
        {remaining > 0 && `${remaining} photo${many ? 's' : ''} t'attend${many ? 'ent' : ''}. `}
        {goals.length > 1 && 'Combien pour cette fois ?'}
      </p>
      <div className="session-goals">
        {goals.map((goal) => (
          <button
            key={String(goal)}
            type="button"
            className={
              goal === lastGoal || goals.length === 1
                ? 'session-goal play-button'
                : 'session-goal play-button quiet'
            }
            onClick={() => onStart(goal)}
          >
            <span className="play-face">
              {goal !== null ? `${goal} photos` : goals.length > 1 ? 'Sans limite' : "C'est parti"}
            </span>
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
  const cards = topSubjects(session).flatMap(([id, count]) => {
    const subject = subjects.find((s) => s.id === id)
    return subject ? { ...subject, count } : []
  })
  const earned = Math.max(0, tokens - session.tokensAtStart)

  return (
    <div className="session-dialog game-bg" role="dialog" aria-label="Partie terminée">
      {cards.length > 0 ? (
        <CardFan cards={cards} />
      ) : (
        <p className="celebration-emoji" aria-hidden="true">
          <Emoji char="🎉" />
        </p>
      )}
      <h2>Partie terminée !</h2>
      <ul className="session-tiles">
        <Tile value={kept} label={kept > 1 ? 'gardées' : 'gardée'} />
        {session.rejected > 0 && (
          <Tile value={session.rejected} label={session.rejected > 1 ? 'écartées' : 'écartée'} />
        )}
        {session.waouh > 0 && <Tile value={session.waouh} label="Waouh" emoji="😍" />}
        {earned > 0 && <Tile value={`+${earned}`} label={earned > 1 ? 'pièces' : 'pièce'} emoji="🪙" />}
      </ul>
      <p className="session-sub">Tout est enregistré. Reviens quand tu veux.</p>
      <div className="session-goals is-column">
        <button type="button" className="session-goal play-button quiet" onClick={onHome}>
          <span className="play-face">Retour à l'accueil</span>
        </button>
        <button type="button" className="session-goal play-button quiet" onClick={onAgain}>
          <span className="play-face">Encore une partie</span>
        </button>
      </div>
    </div>
  )
}

/** Un chiffre du bilan. */
function Tile({ value, label, emoji }: { value: number | string; label: string; emoji?: string }) {
  return (
    <li>
      <strong>
        {value} {emoji && <Emoji char={emoji} />}
      </strong>
      {label}
    </li>
  )
}
