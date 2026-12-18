import { z } from 'zod'

/**
 * Les expérimentations (demande du 18/12) : deux essais indépendants, éteints par défaut.
 * - refuge : la nouvelle direction artistique (palette du Refuge), purement visuelle ;
 * - simpleSort : le tri en deux temps (Écarter ou Garder, puis le dossier).
 */
export const experimentFlags = z.object({
  refuge: z.boolean().default(false),
  simpleSort: z.boolean().default(false),
})
export type ExperimentFlags = z.infer<typeof experimentFlags>
export type ExperimentId = keyof ExperimentFlags

export const NO_EXPERIMENTS: ExperimentFlags = { refuge: false, simpleSort: false }
