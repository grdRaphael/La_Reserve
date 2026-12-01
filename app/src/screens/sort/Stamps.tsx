import type { CSSProperties } from 'react'
import type { SubjectOption } from '../../lib/subjectSuggestions'

/** Places des tampons sur la photo, l'un après l'autre, un peu de travers comme à la main. */
const SPOTS = [
  { left: 7, top: 9, angle: -11 },
  { left: 52, top: 66, angle: 8 },
  { left: 55, top: 10, angle: 6 },
  { left: 8, top: 64, angle: -5 },
  { left: 30, top: 38, angle: -3 },
]

/**
 * Tampons posés sur la photo (ticket n°30), sur l'idée de Papers, Please : chaque sujet
 * choisi laisse son empreinte, qui s'écrase avec un petit rebond. Retirer le sujet retire
 * le tampon.
 */
export function Stamps({ subjects }: { subjects: SubjectOption[] }) {
  return (
    <div className="stamps" aria-hidden="true">
      {subjects.map((subject, index) => {
        const spot = SPOTS[index % SPOTS.length] ?? { left: 30, top: 38, angle: 0 }
        return (
          <span
            key={subject.id}
            className="stamp"
            style={
              {
                '--stamp-color': subject.color ?? '#F2A93B',
                '--stamp-angle': `${spot.angle}deg`,
                left: `${spot.left}%`,
                top: `${spot.top}%`,
              } as CSSProperties
            }
          >
            <span className="stamp-emoji">{subject.emoji ?? '🏷️'}</span>
            {subject.label}
          </span>
        )
      })}
    </div>
  )
}
