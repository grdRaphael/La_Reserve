/**
 * Mesure du temps d'affichage de la photo suivante (critère du ticket n°15 :
 * moins de 100 ms en Wi-Fi, moins de 300 ms en 4G). Visible avec « ?mesures » dans l'adresse.
 */

export type DisplayStats = {
  shown: number
  medianMs: number | null
  p95Ms: number | null
  maxMs: number | null
  /** Part des photos déjà prêtes (préchargées) au moment de les afficher, en %. */
  readyRate: number | null
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return Math.round(sorted[index] ?? 0)
}

export class DisplayMetrics {
  private times: number[] = []
  private ready = 0

  record(ms: number, wasReady: boolean) {
    this.times.push(ms)
    if (wasReady) this.ready += 1
  }

  stats(): DisplayStats {
    const count = this.times.length
    return {
      shown: count,
      medianMs: percentile(this.times, 50),
      p95Ms: percentile(this.times, 95),
      maxMs: count ? Math.round(Math.max(...this.times)) : null,
      readyRate: count ? Math.round((this.ready / count) * 100) : null,
    }
  }
}
