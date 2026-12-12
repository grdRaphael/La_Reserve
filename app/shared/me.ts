/** Réponse de GET /api/me : qui est connecté (ticket n°11). */
export type MeResponse = {
  /** L'adresse du compte connecté ; null en démonstration. */
  email: string | null
  /** Seuls les comptes (le développeur et l'utilisateur) pourront importer des photos. */
  canImport: boolean
  /** Version de démonstration, ouverte aux visiteurs du portfolio, avec des photos d'exemple. */
  demo: boolean
}
