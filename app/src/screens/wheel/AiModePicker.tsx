import { type AiMode, setAiMode, useAiMode } from '../../lib/useAiMode'
import { Emoji } from '../../ui/Emoji'

export const AI_MODE_CHOICES: { id: AiMode; emoji: string; label: string; hint: string }[] = [
  {
    id: 'shiny',
    emoji: '✨',
    label: 'Carte brillante',
    hint: 'La carte du sujet deviné brille dans la main avec un petit ✨. C’est toi qui la poses.',
  },
  {
    id: 'auto',
    emoji: '🪄',
    label: 'Autocollant automatique',
    hint: 'Quand l’IA est sûre d’elle, l’autocollant se pose tout seul. Touche la carte pour le retirer.',
  },
  {
    id: 'off',
    emoji: '✋',
    label: 'Sans IA',
    hint: 'Les cartes viennent du dossier, de la rafale et de tes choix récents.',
  },
]

/**
 * Ce que fait l'IA de ce qu'elle reconnaît (ticket n°43, demande du 07/12). Le choix est
 * gardé sur l'appareil, comme le style de roue.
 */
export function AiModePicker({ onPicked }: { onPicked: (label: string) => void }) {
  const current = useAiMode()
  return (
    <div className="style-picker" role="radiogroup" aria-label="Suggestions par IA">
      {AI_MODE_CHOICES.map((mode) => (
        // biome-ignore lint/a11y/useSemanticElements: cartes cliquables, plus simples en boutons
        <button
          key={mode.id}
          type="button"
          role="radio"
          aria-checked={mode.id === current}
          className={mode.id === current ? 'style-card chosen' : 'style-card'}
          onClick={() => {
            setAiMode(mode.id)
            onPicked(mode.label)
          }}
        >
          <span className={`style-schematic ai-mode-icon is-${mode.id}`} aria-hidden="true">
            <Emoji char={mode.emoji} />
          </span>
          <span className="style-text">
            <strong>{mode.label}</strong>
            <small>{mode.hint}</small>
          </span>
        </button>
      ))}
      <p className="wheel-hint">
        L’IA reste gratuite : si l’offre gratuite du jour est épuisée, elle se met en pause jusqu’au lendemain
        et on trie à la main. Le choix vaut pour ce téléphone.
      </p>
    </div>
  )
}
