import type { AiMode } from '../../lib/useAiMode'

/** Ce que fait l'IA de ce qu'elle reconnaît (ticket n°43, demande du 07/12). */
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
