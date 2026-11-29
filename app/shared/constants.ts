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
/** Tokens gagnés à chaque palier (réglage provisoire, à affiner au ticket n°28). */
export const TOKENS_PER_MILESTONE = 10
