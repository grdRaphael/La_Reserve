/**
 * Suggestion des sujets par IA (ticket n°43, demande du 07/12) avec Workers AI.
 *
 * Le modèle d'« embeddings » multimodal EmbeddingGemma 2 place les images et les textes dans
 * le même espace (comme CLIP) : on compare chaque photo à une courte description de chaque
 * sujet (« a photo of a lion »), et les sujets les plus proches deviennent des suggestions.
 * Une photo coûte environ 260 tokens, soit ~0,04 « neurone » : les 4 700 photos tiennent
 * largement dans l'offre gratuite de 10 000 neurones par jour. Un garde-fou quotidien
 * (voir aiBudget) garantit que l'app ne dépasse jamais l'offre gratuite.
 */

export const AI_MODEL = '@cf/google/embeddinggemma-2'

/** Prix du modèle : 154 neurones par million de tokens (tarif Workers AI, 12/2026). */
export const NEURONS_PER_MILLION_TOKENS = 154

/**
 * Plafond quotidien que l'app s'autorise, sous les 10 000 neurones gratuits par jour (remis
 * à zéro à minuit UTC), avec une marge pour tout autre usage du compte.
 */
export const DAILY_NEURON_BUDGET = 8_000

/** Une description anglaise par sujet de la liste de départ : le modèle les comprend mieux. */
export const SUBJECT_PROMPTS: Readonly<Record<string, string>> = {
  lion: 'a lion or a lioness',
  leopard: 'a leopard with rosette spots',
  guepard: 'a cheetah with solid black spots',
  elephant: 'an elephant',
  buffle: 'a cape buffalo',
  rhinoceros: 'a rhinoceros',
  hippopotame: 'a hippopotamus',
  girafe: 'a giraffe',
  zebre: 'a zebra',
  gnou: 'a wildebeest',
  antilope: 'an antelope, gazelle or impala',
  phacochere: 'a warthog',
  hyene: 'a hyena',
  lycaon: 'an african wild dog',
  singe: 'a monkey or a baboon',
  nyala: 'a nyala or kudu antelope with spiral horns',
  crocodile: 'a crocodile',
  suricate: 'a meerkat or a mongoose',
  autruche: 'an ostrich',
  flamant: 'a flamingo',
  rapace: 'a bird of prey, an eagle or a vulture',
  oiseau: 'a small colorful bird',
  domestique: 'a farm animal, a cow, a goat or a dog',
  savane: 'the african savanna landscape',
  desert: 'a desert landscape with sand dunes',
  montagne: 'a mountain or canyon landscape',
  foret: 'a forest',
  riviere: 'a lake or a river',
  cote: 'a beach and the ocean coast',
  ville: 'a town or a village with houses',
  ciel: 'a sunset or a dramatic sky',
  portrait: 'a portrait of one person',
  groupe: 'a group of people',
  enfants: 'children',
  compagnons: 'tourists on a safari trip',
  selfie: 'a selfie',
  marche: 'a market with stalls',
  artisanat: 'handicrafts or people working',
  fete: 'people dancing at a celebration',
  repas: 'a meal on a table',
  transport: 'a car or a safari vehicle on a road',
}

/** Ce qu'on compare à la photo pour un sujet (les sujets créés dans l'app : leur nom). */
export function subjectQuery(subject: { id: string; label: string }): string {
  const described = SUBJECT_PROMPTS[subject.id] ?? subject.label
  return `task: search result | query: a photo of ${described}`
}

/** Les octets d'une image en « data URI » base64, par morceaux (rapide, peu de CPU). */
export function toDataUri(bytes: Uint8Array, mime: string): string {
  let binary = ''
  const chunk = 0x8000
  for (let at = 0; at < bytes.length; at += chunk) {
    binary += String.fromCharCode(...bytes.subarray(at, at + chunk))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    dot += x * y
    normA += x * x
    normB += y * y
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB)
}

/** Neurones consommés pour un nombre de tokens. */
export function neuronsFor(tokens: number): number {
  return (tokens * NEURONS_PER_MILLION_TOKENS) / 1_000_000
}

type EmbeddingResponse = {
  data?: { index?: number; embedding: number[] }[]
  usage?: { prompt_tokens?: number; total_tokens?: number }
}

type Content = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[]

/** Appelle le modèle : une conversation = un vecteur. Rend les vecteurs et les tokens utilisés. */
export async function embed(
  ai: Ai,
  contents: readonly Content[],
): Promise<{ vectors: number[][]; tokens: number }> {
  const run = ai.run.bind(ai) as unknown as (model: string, input: unknown) => Promise<EmbeddingResponse>
  const response = await run(AI_MODEL, {
    messages: contents.map((content) => [{ role: 'user', content }]),
  })
  const data = [...(response.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
  return {
    vectors: data.map((entry) => entry.embedding),
    tokens: response.usage?.total_tokens ?? response.usage?.prompt_tokens ?? 0,
  }
}

/** Erreur Workers AI « offre gratuite du jour épuisée » (code 3036) ou trop de demandes. */
export function isQuotaError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error)
  return /3036|daily free allocation|neurons/i.test(text)
}

/** Prochaine remise à zéro du quota Workers AI : minuit UTC. */
export function nextQuotaReset(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
}

/** Un vecteur en Float32 encodé base64 (3 Ko pour 768 nombres), pour la base et R2. */
export function encodeVector(vector: readonly number[]): string {
  return toDataUri(new Uint8Array(new Float32Array(vector).buffer), '').replace(/^data:;base64,/, '')
}

export function decodeVector(encoded: string): Float32Array {
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Float32Array(bytes.buffer)
}

/** En dessous, la moyenne d'un sujet est trop peu fiable pour corriger les scores. */
export const MIN_STAT_COUNT = 30
/** Douceur du « softmax » sur les scores corrigés (réglée à l'essai du 07/12). */
export const SCORE_TEMPERATURE = 0.01
/**
 * Écart minimal entre le premier et le deuxième sujet pour poser le premier d'office
 * (mode automatique). À l'essai du 07/12 : 21 photos sur 30 au-dessus, aucune erreur.
 */
export const CONFIDENT_MARGIN = 0.015
export const AI_SUGGESTION_COUNT = 5

/**
 * Les sujets les plus probables pour une photo, à partir de son vecteur. La similarité
 * moyenne de chaque sujet (sur toutes les photos analysées) est retirée de son score.
 */
export function scoreEmbedding(
  image: ArrayLike<number>,
  subjects: readonly { id: string; vector: ArrayLike<number> }[],
  means: ReadonlyMap<string, { mean: number; count: number }>,
): { suggestions: { tagId: string; score: number }[]; confident: string | null } {
  if (subjects.length === 0) return { suggestions: [], confident: null }
  const reliable = [...means.values()].filter((stat) => stat.count >= MIN_STAT_COUNT)
  const centered = reliable.length > 0
  const fallback = centered ? reliable.reduce((sum, stat) => sum + stat.mean, 0) / reliable.length : 0
  const entries = subjects.map((subject) => {
    const similarity = cosine(image, subject.vector)
    const stat = means.get(subject.id)
    const mean = !centered ? 0 : stat && stat.count >= MIN_STAT_COUNT ? stat.mean : fallback
    return { tagId: subject.id, value: similarity - mean }
  })
  entries.sort((a, b) => b.value - a.value)
  const best = entries[0]?.value ?? 0
  const weights = entries.map((entry) => Math.exp((entry.value - best) / SCORE_TEMPERATURE))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const first = entries[0]
  const second = entries[1]
  const confident =
    centered && first && (!second || first.value - second.value >= CONFIDENT_MARGIN) ? first.tagId : null
  return {
    suggestions: entries.slice(0, AI_SUGGESTION_COUNT).map((entry, index) => ({
      tagId: entry.tagId,
      score: Number(((weights[index] ?? 0) / total).toFixed(3)),
    })),
    confident,
  }
}

/** Le jour UTC (AAAA-MM-JJ) : le quota Workers AI repart à minuit UTC. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10)
}
