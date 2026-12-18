/** Réponse de GET /api/me : qui est connecté (ticket n°11). */
export type MeResponse = {
  /** L'identifiant du compte connecté ; null en démonstration. */
  username: string | null
  /** Seuls les comptes (l'utilisateur et le développeur) pourront importer des photos. */
  canImport: boolean
  /** Le premier compte créé : il peut inviter quelqu'un à créer un compte. */
  isAdmin: boolean
  /** Version de démonstration, ouverte aux visiteurs du portfolio, avec des photos d'exemple. */
  demo: boolean
  /** L'accueil des îles, en essai privé : le compte admin seulement (ticket n°78). */
  islands: boolean
  /** La section « Expérimentations » des réglages : compte admin et démonstration (demande du 18/12). */
  experiments: boolean
}

/** Réponse d'erreur de POST /api/auth/login. */
export type LoginError = { error: string; retryAfter?: number }

/** Réponse de GET /api/auth/status. */
export type AuthStatusResponse = {
  /** Aucun compte encore : le premier se crée sans invitation et devient administrateur. */
  firstAccount: boolean
}

/** Réponse de POST /api/invites : le code, à donner à la personne invitée. */
export type InviteResponse = { code: string; expiresAt: number }

/** Réponse de GET /api/accounts (administrateur). */
export type AccountsResponse = { accounts: { username: string; role: 'admin' | 'member' }[] }

/** Réponse de GET /api/auth/reset : le compte dont on choisit le nouveau mot de passe. */
export type ResetInfoResponse = { username: string }
