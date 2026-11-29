/** Valeurs fixes partagées par la base, l'API et l'app. */

export const PHOTO_STATUSES = ['to_sort', 'sorted', 'rejected'] as const
export const TAG_KINDS = ['subject', 'defect', 'mood', 'free'] as const
export const SUGGESTION_SOURCES = ['folder', 'ai'] as const
export const USAGES = ['expo', 'insta', 'archive'] as const

export type PhotoStatus = (typeof PHOTO_STATUSES)[number]
export type TagKind = (typeof TAG_KINDS)[number]
export type SuggestionSource = (typeof SUGGESTION_SOURCES)[number]
export type Usage = (typeof USAGES)[number]

/** Un palier tous les 10 photos d'un même sujet (ticket n°28). */
export const PHOTOS_PER_MILESTONE = 10
/** Tokens gagnés à chaque palier d'un sujet. */
export const TOKENS_PER_MILESTONE = 10
/** Palier global : toutes les 50 photos triées, tous sujets confondus (ticket n°28). */
export const PHOTOS_PER_GLOBAL_MILESTONE = 50
/** Tokens gagnés à chaque palier global. */
export const TOKENS_PER_GLOBAL_MILESTONE = 25
