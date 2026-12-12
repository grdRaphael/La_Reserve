/** Réponse de GET /api/me : qui est connecté (ticket n°11). */
export type MeResponse = {
  /** L'identifiant du compte connecté ; null en démonstration. */
  username: string | null
  /** Seuls les comptes (l'utilisateur et le développeur) pourront importer des photos. */
  canImport: boolean
  /** Version de démonstration, ouverte aux visiteurs du portfolio, avec des photos d'exemple. */
  demo: boolean
}

/** Réponse d'erreur de POST /api/auth/login. */
export type LoginError = { error: string; retryAfter?: number }
