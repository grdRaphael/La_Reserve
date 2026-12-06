import { useEffect } from 'react'
import type { Milestone } from '../../../shared/api'
import { PHOTOS_PER_MILESTONE } from '../../../shared/constants'
import { celebrate, fireworkColors } from '../../lib/fireworks'
import { playFanfare } from '../../lib/sound'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { Emoji } from '../../ui/Emoji'

/**
 * Grande célébration d'un palier (ticket n°28) : 10 photos d'un sujet, ou 50 photos
 * triées en tout. Feu d'artifice plein écran, fanfare, tokens gagnés.
 */
export function Celebration({
  milestone,
  subjects,
  onClose,
}: {
  milestone: Milestone
  subjects: SubjectOption[]
  onClose: () => void
}) {
  const subject = milestone.kind === 'subject' ? subjects.find((s) => s.id === milestone.tagId) : undefined

  useEffect(() => {
    const colors =
      milestone.kind === 'subject'
        ? fireworkColors(milestone.tagId, subject?.color ?? null)
        : ['#F2A93B', '#E76F51', '#2EC4B6', '#FF8FAB', '#90BE6D']
    celebrate(colors)
    playFanfare()
  }, [milestone, subject])

  const title =
    milestone.kind === 'subject'
      ? `${milestone.level * PHOTOS_PER_MILESTONE} photos de ${subject?.label ?? 'ce sujet'} !`
      : `${milestone.photos} photos triées !`

  return (
    <div className="celebration" role="dialog" aria-label="Palier atteint">
      <p className="celebration-emoji" aria-hidden="true">
        <Emoji char={milestone.kind === 'subject' ? (subject?.emoji ?? '🎉') : '🎉'} />
      </p>
      <h2>{title}</h2>
      <p className="celebration-sub">
        {milestone.kind === 'subject' ? `Palier ${milestone.level} atteint` : 'Palier de la Réserve atteint'}{' '}
        · +{milestone.tokens} <Emoji char="🪙" />
      </p>
      <button type="button" className="primary" onClick={onClose}>
        Continuer
      </button>
    </div>
  )
}
