/** Réponse de GET /api/health, partagée entre l'API et l'app. */
export interface HealthResponse {
  ok: boolean
  env: string
  checks: {
    api: boolean
    database: boolean
    photos: boolean
  }
}
