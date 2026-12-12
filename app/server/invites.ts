/**
 * Codes d'invitation (ticket n°11) : l'administrateur en crée un, la personne invitée le tape
 * (ou ouvre le lien) pour créer son compte. 10 caractères sans lettres ambiguës (0/O, 1/I),
 * soit 50 bits de hasard : impossible à deviner. La base ne garde que leur empreinte.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const INVITE_MS = 7 * 24 * 60 * 60 * 1000

/** « K7M2P-QX9RB » : deux groupes de cinq, plus faciles à recopier. */
export function newInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  const chars = [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length])
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`
}

/** Tolère minuscules, espaces et tirets : « k7m2p qx9rb » vaut « K7M2P-QX9RB ». */
export function normalizeInviteCode(code: string): string {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return clean.length === 10 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean
}
