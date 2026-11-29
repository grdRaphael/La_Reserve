import type { Usage } from '../../../shared/constants'
import { USAGE_LABELS } from '../../../shared/usageRules'

/**
 * Usages de la photo (ticket n°20) : proposés en direct par les règles selon le coup de
 * cœur et la netteté. Un tap en ajoute ou en retire un ; le petit ✋ signale un choix fait
 * à la main, que les règles ne changeront plus.
 */
export function UsageChips({
  usages,
  onToggle,
}: {
  usages: { usage: Usage; enabled: boolean; forced: boolean }[]
  onToggle: (usage: Usage) => void
}) {
  return (
    <div className="usage-chips">
      {usages.map(({ usage, enabled, forced }) => (
        <button
          key={usage}
          type="button"
          className={enabled ? 'usage-chip on' : 'usage-chip'}
          aria-pressed={enabled}
          onClick={() => onToggle(usage)}
          title={forced ? 'Choisi à la main' : 'Proposé selon tes réponses'}
        >
          <span aria-hidden="true">{USAGE_LABELS[usage].emoji}</span> {USAGE_LABELS[usage].label}
          {forced && (
            <span className="usage-forced" role="img" aria-label="choisi à la main">
              ✋
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
