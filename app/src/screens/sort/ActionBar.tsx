import { SHARPNESS_LEVELS } from '../../lib/sortFlow'
import type { SwipeAction } from '../../lib/swipe'

/**
 * Les décisions au doigt (ticket n°30), pour qui préfère toucher que glisser : écarter,
 * bof, belle, waouh. Juste au-dessus, la netteté (une puce qui tourne) et les usages.
 */
export function ActionBar({
  disabled,
  onAction,
  onBof,
}: {
  disabled: boolean
  onAction: (action: SwipeAction) => void
  onBof: () => void
}) {
  return (
    <div className="action-bar">
      <ActionButton
        label="Écarter"
        emoji="✕"
        tone="reject"
        disabled={disabled}
        onPress={() => onAction('reject')}
      />
      <ActionButton label="Bof" emoji="😐" tone="bof" disabled={disabled} onPress={onBof} />
      <ActionButton
        label="Belle"
        emoji="✓"
        tone="keep"
        disabled={disabled}
        onPress={() => onAction('keep')}
      />
      <ActionButton
        label="Waouh"
        emoji="😍"
        tone="love"
        disabled={disabled}
        onPress={() => onAction('love')}
      />
    </div>
  )
}

function ActionButton({
  label,
  emoji,
  tone,
  disabled,
  onPress,
}: {
  label: string
  emoji: string
  tone: string
  disabled: boolean
  onPress: () => void
}) {
  return (
    <button type="button" className={`action-button ${tone}`} disabled={disabled} onClick={onPress}>
      <span className="action-icon glass-round" aria-hidden="true">
        {emoji}
      </span>
      <span className="action-label">{label}</span>
    </button>
  )
}

/** Puce de netteté : un tap passe de « Nette » à « Légèrement floue », puis « Floue ». */
export function SharpnessChip({ value, onCycle }: { value: number; onCycle: () => void }) {
  const level = SHARPNESS_LEVELS.find((item) => item.value === value) ?? SHARPNESS_LEVELS[0]
  return (
    <button
      type="button"
      className={value === 3 ? 'usage-chip on sharp' : 'usage-chip blurry'}
      onClick={onCycle}
      aria-label={`Netteté : ${level.label}. Toucher pour changer`}
    >
      <span aria-hidden="true">{value === 3 ? '✦' : '〰️'}</span> {level.label}
    </button>
  )
}
