import { type CSSProperties, forwardRef } from 'react'
import type { SubjectOption } from '../../lib/subjectSuggestions'

/**
 * Appui long sur la photo (ticket n°30), comme les réactions de Facebook : la rangée des
 * sujets de la main apparaît sous le doigt ; on glisse jusqu'au bon, il grossit, et on
 * relâche pour le poser. Relâcher ailleurs ne pose rien.
 */
export const ReactionBar = forwardRef<
  HTMLDivElement,
  { subjects: SubjectOption[]; active: number | null; top: number; chosenIds: Set<string> }
>(function ReactionBar({ subjects, active, top, chosenIds }, ref) {
  return (
    <div ref={ref} className="reaction-bar glass" style={{ top }} aria-hidden="true">
      {subjects.map((subject, index) => (
        <span
          key={subject.id}
          className={['reaction', index === active && 'active', chosenIds.has(subject.id) && 'chosen']
            .filter(Boolean)
            .join(' ')}
          style={{ '--card-color': subject.color ?? '#8D99AE' } as CSSProperties}
        >
          <span className="reaction-emoji">{subject.emoji ?? '🏷️'}</span>
          {index === active && <span className="reaction-label">{subject.label}</span>}
        </span>
      ))}
    </div>
  )
})

/** Quelle bulle est sous le doigt ? (null s'il est trop loin de la rangée) */
export function reactionAt(bar: DOMRect, count: number, x: number, y: number): number | null {
  if (count === 0 || y < bar.top - 70 || y > bar.bottom + 70) return null
  if (x < bar.left || x > bar.right) return null
  return Math.min(count - 1, Math.floor(((x - bar.left) / bar.width) * count))
}
