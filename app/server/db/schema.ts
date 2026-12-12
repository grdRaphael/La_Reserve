/**
 * Schéma de la base D1 (SQLite), décrit avec Drizzle.
 * Toute modification se fait ici, puis `npm run db:generate` écrit la migration SQL
 * correspondante dans migrations/. Ne jamais modifier une migration déjà appliquée.
 */
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { PHOTO_STATUSES, SUGGESTION_SOURCES, TAG_KINDS, USAGES } from '../../shared/constants'

/** Date d'écriture côté base, en millisecondes depuis 1970 (précision à la seconde). */
const nowMs = sql`(unixepoch() * 1000)`

const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs)
const updatedAt = () => integer('updated_at', { mode: 'timestamp_ms' }).notNull().default(nowMs)

export { PHOTO_STATUSES, SUGGESTION_SOURCES, TAG_KINDS, USAGES }

/** Une photo du voyage (une paire CR3 + JPG compte pour une seule photo). */
export const photo = sqliteTable(
  'photo',
  {
    /** Identifiant stable, calculé par le script d'import à partir du chemin d'origine. */
    id: text('id').primaryKey(),
    /** Chemin sur le disque dur, sans extension (ex. « 2024/2024_10_15_EC Lions Zebra/IMG_1234 »). */
    sourcePath: text('source_path').notNull().unique(),
    /** Fichiers d'origine : « CR3+JPG », « CR3 » ou « JPG ». */
    sourceFormat: text('source_format').notNull(),
    /**
     * Taille en octets de l'original principal (le .CR3, sinon le .JPG). Avec la date de prise
     * de vue, c'est l'empreinte qui permet de retrouver l'original s'il a été déplacé (ticket n°48).
     */
    sourceSize: integer('source_size'),
    /** Nom du dossier : date, lieu et animaux de la sortie. */
    folder: text('folder').notNull(),
    /** Heure de prise de vue, heure locale de l'appareil (ISO 8601 sans fuseau). */
    takenAt: text('taken_at'),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    latitude: real('latitude'),
    longitude: real('longitude'),

    /** Clés des fichiers dans R2. La version HD n'existe que pour les candidates à l'expo. */
    thumbKey: text('thumb_key').notNull(),
    displayKey: text('display_key').notNull(),
    hdKey: text('hd_key'),

    /** Netteté mesurée par le script sur l'original (ticket n°42). */
    sharpnessScore: real('sharpness_score'),
    /** Empreinte visuelle, pour repérer rafales, doublons et photos jumelles. */
    visualHash: text('visual_hash'),
    /** Photos prises dans la même rafale (ticket n°33). */
    burstId: text('burst_id'),

    /** Rang tiré au hasard à l'import : l'ordre de passage au tri (ticket n°16). */
    shuffleRank: integer('shuffle_rank').notNull(),
    status: text('status', { enum: PHOTO_STATUSES }).notNull().default('to_sort'),
    /** Catégorie choisie à l'étape 1 (une seule par photo, ticket n°17). */
    category: text('category'),
    /** Coup de cœur à l'étape 3 : 1 Nulle, 2 Bof, 3 Belle, 4 Waouh. */
    love: integer('love'),
    /** Netteté jugée à l'étape 3 : 1 Floue, 2 Légèrement floue, 3 Nette. */
    sharpness: integer('sharpness'),
    sortedAt: integer('sorted_at', { mode: 'timestamp_ms' }),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // La file du tri : « la prochaine photo à trier » est une simple lecture d'index.
    index('photo_queue_idx').on(t.status, t.shuffleRank),
    index('photo_burst_idx').on(t.burstId),
    index('photo_taken_at_idx').on(t.takenAt),
    check('photo_status_check', sql`${t.status} in ('to_sort', 'sorted', 'rejected')`),
    check('photo_love_check', sql`${t.love} between 1 and 4`),
    check('photo_sharpness_check', sql`${t.sharpness} between 1 and 3`),
  ],
)

/** Un tag : sujet (lion, savane…), défaut (flou, barrière…), ambiance ou tag libre. */
export const tag = sqliteTable(
  'tag',
  {
    /** Identifiant lisible pour les tags de la liste (« lion »), aléatoire pour ceux créés dans l'app. */
    id: text('id').primaryKey(),
    kind: text('kind', { enum: TAG_KINDS }).notNull(),
    /** Pour un sujet : sa catégorie (animaux, paysages…). */
    category: text('category'),
    label: text('label').notNull(),
    /** Couleur du feu d'artifice (#RRGGBB) et emoji. */
    color: text('color'),
    emoji: text('emoji'),
    /** Créé pendant le tri (ticket n°21) plutôt que venu de la liste de départ. */
    isCustom: integer('is_custom', { mode: 'boolean' }).notNull().default(false),
    /** Masqué plutôt que supprimé, pour ne jamais perdre de tri. */
    hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('tag_label_unique').on(t.kind, sql`lower(${t.label})`),
    check('tag_kind_check', sql`${t.kind} in ('subject', 'defect', 'mood', 'free')`),
  ],
)

/** Les tags posés sur une photo. */
export const photoTag = sqliteTable(
  'photo_tag',
  {
    photoId: text('photo_id')
      .notNull()
      .references(() => photo.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tag.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.photoId, t.tagId] }), index('photo_tag_tag_idx').on(t.tagId)],
)

/** Sujets suggérés (nom de dossier, IA) : jamais posés d'office, seulement proposés. */
export const photoSuggestion = sqliteTable(
  'photo_suggestion',
  {
    photoId: text('photo_id')
      .notNull()
      .references(() => photo.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tag.id, { onDelete: 'cascade' }),
    source: text('source', { enum: SUGGESTION_SOURCES }).notNull(),
    /** Confiance de l'IA entre 0 et 1 (vide pour les noms de dossier). */
    score: real('score'),
  },
  (t) => [
    primaryKey({ columns: [t.photoId, t.tagId, t.source] }),
    check('photo_suggestion_source_check', sql`${t.source} in ('folder', 'ai')`),
  ],
)

/** Usages d'une photo : Expo, Insta, Archive (ticket n°20). */
export const photoUsage = sqliteTable(
  'photo_usage',
  {
    photoId: text('photo_id')
      .notNull()
      .references(() => photo.id, { onDelete: 'cascade' }),
    usage: text('usage', { enum: USAGES }).notNull(),
    /** Faux = usage retiré : la règle automatique ne le remettra pas. */
    enabled: integer('enabled', { mode: 'boolean' }).notNull(),
    /** Vrai = choisi à la main plutôt que proposé par les règles. */
    forced: integer('forced', { mode: 'boolean' }).notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.photoId, t.usage] }),
    index('photo_usage_usage_idx').on(t.usage, t.enabled),
    check('photo_usage_usage_check', sql`${t.usage} in ('expo', 'insta', 'archive')`),
  ],
)

/**
 * Progression d'un sujet dans la Réserve. Le nombre de photos se calcule depuis photo_tag ;
 * on ne garde ici que le dernier palier déjà fêté, pour ne jamais fêter deux fois le même.
 */
export const progress = sqliteTable(
  'progress',
  {
    tagId: text('tag_id')
      .primaryKey()
      .references(() => tag.id, { onDelete: 'cascade' }),
    /** Dernier palier fêté : 1 = 10 photos, 2 = 20 photos… */
    level: integer('level').notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [check('progress_level_check', sql`${t.level} >= 0`)],
)

/** État global du jeu : une seule ligne (id = 1). */
export const gameState = sqliteTable(
  'game_state',
  {
    id: integer('id').primaryKey(),
    tokens: integer('tokens').notNull().default(0),
    /** Dernier palier global fêté : 1 = 50 photos triées, 2 = 100… (ticket n°28). */
    globalLevel: integer('global_level').notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('game_state_single_row', sql`${t.id} = 1`),
    check('game_state_tokens_check', sql`${t.tokens} >= 0`),
  ],
)

/**
 * Journal de toutes les actions (tag posé, photo écartée, duel…). Sert à annuler,
 * aux statistiques, et à ne rien perdre hors connexion : l'app crée l'identifiant,
 * donc une action renvoyée deux fois au retour du réseau n'est enregistrée qu'une fois.
 */
export const event = sqliteTable(
  'event',
  {
    /** UUID créé par l'app au moment du geste. */
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    photoId: text('photo_id').references(() => photo.id, { onDelete: 'set null' }),
    payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>(),
    /** Heure du geste sur le téléphone. */
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    /** Heure de réception par le serveur. */
    receivedAt: integer('received_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    undoneAt: integer('undone_at', { mode: 'timestamp_ms' }),
  },
  (t) => [index('event_photo_idx').on(t.photoId), index('event_created_at_idx').on(t.createdAt)],
)

export type Photo = typeof photo.$inferSelect
export type NewPhoto = typeof photo.$inferInsert
export type Tag = typeof tag.$inferSelect
export type NewTag = typeof tag.$inferInsert
export type Event = typeof event.$inferSelect
export type NewEvent = typeof event.$inferInsert

/**
 * Analyse IA d'une photo (ticket n°43) : son « embedding » (vecteur EmbeddingGemma 2, en
 * Float32 encodé base64). Les scores des sujets se recalculent à la lecture : un sujet créé
 * plus tard est comparé aux photos déjà analysées sans rappeler l'IA.
 */
export const photoAi = sqliteTable('photo_ai', {
  photoId: text('photo_id')
    .primaryKey()
    .references(() => photo.id, { onDelete: 'cascade' }),
  model: text('model').notNull(),
  embedding: text('embedding').notNull(),
  analyzedAt: integer('analyzed_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
})

/**
 * Similarité moyenne de chaque sujet sur les photos analysées : on la retire du score, sinon
 * certains sujets (« hippopotame ») ressortent pour toutes les photos (essai du 07/12).
 */
export const aiSubjectStat = sqliteTable('ai_subject_stat', {
  tagId: text('tag_id')
    .primaryKey()
    .references(() => tag.id, { onDelete: 'cascade' }),
  sum: real('sum').notNull().default(0),
  count: integer('count').notNull().default(0),
})

/** Consommation Workers AI par jour (UTC) : garde-fou pour rester dans l'offre gratuite. */
export const aiUsage = sqliteTable('ai_usage', {
  /** AAAA-MM-JJ, jour UTC (le quota Workers AI repart à minuit UTC). */
  day: text('day').primaryKey(),
  tokens: integer('tokens').notNull().default(0),
  /** Moment où l'offre gratuite du jour a été épuisée (vide sinon). */
  exhaustedAt: integer('exhausted_at', { mode: 'timestamp_ms' }),
})

/**
 * Comptes de la connexion privée (ticket n°11). Le premier compte créé devient administrateur ;
 * les suivants ne peuvent s'inscrire qu'avec une invitation de l'administrateur.
 */
export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  /** Identifiant tapé à la connexion, en minuscules. */
  username: text('username').notNull().unique(),
  /** Empreinte PBKDF2-SHA256 du mot de passe (jamais le mot de passe lui-même), en base64. */
  passwordHash: text('password_hash').notNull(),
  /** Sel aléatoire propre au compte, en base64. */
  passwordSalt: text('password_salt').notNull(),
  passwordIterations: integer('password_iterations').notNull(),
  /** Mauvais mots de passe d'affilée (remis à zéro à la bonne connexion). */
  failedLogins: integer('failed_logins').notNull().default(0),
  /** Après trop d'erreurs, plus aucun essai n'est accepté avant ce moment. */
  lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
  /** « admin » (le premier compte, qui invite) ou « member ». */
  role: text('role', { enum: ['admin', 'member'] })
    .notNull()
    .default('member'),
  createdAt: createdAt(),
})

/** Invitation à créer un compte : un code à usage unique, valable quelques jours. */
export const invite = sqliteTable('invite', {
  /** Empreinte SHA-256 du code, en hexadécimal : la base ne garde jamais le code lui-même. */
  codeHash: text('code_hash').primaryKey(),
  createdBy: text('created_by')
    .notNull()
    .references(() => account.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  /** Le compte créé avec ce code (vide tant qu'il n'a pas servi). */
  usedBy: text('used_by').references(() => account.id, { onDelete: 'set null' }),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
})

/** Une session ouverte (un appareil connecté). Le cookie garde le jeton, la base son empreinte. */
export const session = sqliteTable(
  'session',
  {
    /** Empreinte SHA-256 du jeton du cookie, en hexadécimal : un vol de la base ne donne pas de session. */
    tokenHash: text('token_hash').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('session_account_idx').on(table.accountId)],
)

/**
 * Lien de réinitialisation du mot de passe : l'administrateur le crée pour un compte, la personne
 * l'ouvre et choisit un nouveau mot de passe. Usage unique, valable 24 h, empreinte seulement.
 */
export const passwordReset = sqliteTable('password_reset', {
  codeHash: text('code_hash').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => account.id, { onDelete: 'cascade' }),
  createdBy: text('created_by')
    .notNull()
    .references(() => account.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
})
