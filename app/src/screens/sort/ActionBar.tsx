import { SHARPNESS_LEVELS } from '../../lib/sortFlow'

/**
 * Les deux appréciations sans glissement (ticket n°30) : Bof et Belle. Écarter et Waouh
 * passent par les glissements (← et → loin). Bof et Belle restent en boutons en attendant
 * la réponse de l'amie : elle préférera peut-être deux niveaux seulement, Garder ou Waouh
 * (question du playtest, ticket n°32).
 */
export function ActionBar({
  disabled,
  onKeep,
  onBof,
}: {
  disabled: boolean
  onKeep: () => void
  onBof: () => void
}) {
  return (
    <div className="action-bar">
      <button type="button" className="action-pill" disabled={disabled} onClick={onBof}>
        <span aria-hidden="true">😐</span> Bof
      </button>
      <button type="button" className="action-pill keep" disabled={disabled} onClick={onKeep}>
        <span aria-hidden="true">✓</span> Belle
      </button>
    </div>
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
