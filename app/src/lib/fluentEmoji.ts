/**
 * Icônes Fluent Emoji 3D de Microsoft (licence MIT), retour du 06/12 : à la place des emoji
 * du téléphone. Un fichier par emoji, nommé par ses points de code (« 1f981.webp » pour 🦁),
 * servi par jsDelivr et gardé ensuite sur le téléphone (voir vite.config.ts).
 */
export const FLUENT_3D = 'https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0/assets/'
const VS16 = 'fe0f'

function codes(emoji: string): string[] {
  return [...emoji].map((char) => (char.codePointAt(0) ?? 0).toString(16))
}

/**
 * Les noms possibles du fichier : tel quel, puis avec ou sans le sélecteur « emoji » (FE0F),
 * que les claviers ajoutent ou non (🏷 et 🏷️ sont la même icône).
 */
export function fluentCandidates(emoji: string): string[] {
  const parts = codes(emoji.trim())
  if (parts.length === 0) return []
  const exact = parts.join('-')
  const withVs = parts.includes(VS16) ? null : [parts[0], VS16, ...parts.slice(1)].join('-')
  const withoutVs = parts.includes(VS16) ? parts.filter((part) => part !== VS16).join('-') : null
  return [exact, withVs, withoutVs]
    .filter((name): name is string => !!name)
    .map((name) => `${FLUENT_3D}${name}.webp`)
}
