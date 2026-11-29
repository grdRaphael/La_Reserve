/**
 * Liste de départ des catégories et des sujets (ticket n°3, à valider avec elle).
 * Pour ajouter ou renommer un sujet : modifier cette liste, puis `npm run db:seed:*`.
 * Retirer un sujet de la liste ne le supprime pas de la base : il faut le masquer.
 */

export type CategoryId = 'animals' | 'landscapes' | 'humans' | 'life' | 'details' | 'other'

export type Category = {
  id: CategoryId
  label: string
  emoji: string
  color: string
}

export type Subject = {
  /** Identifiant stable : ne jamais le changer une fois des photos taguées. */
  id: string
  category: CategoryId
  label: string
  emoji: string
  /** Couleur du feu d'artifice. */
  color: string
  /** Mots qui désignent ce sujet dans les noms de dossiers (anglais, pluriels…). */
  aliases?: string[]
}

export const CATEGORIES: readonly Category[] = [
  { id: 'animals', label: 'Animaux', emoji: '🐾', color: '#E9A23B' },
  { id: 'landscapes', label: 'Paysages', emoji: '🏞️', color: '#4C956C' },
  { id: 'humans', label: 'Humains', emoji: '🧑🏾', color: '#E76F51' },
  { id: 'life', label: 'Scènes de vie', emoji: '🛖', color: '#9C6644' },
  { id: 'details', label: 'Détails et objets', emoji: '🔍', color: '#6D597A' },
  { id: 'other', label: 'Autre', emoji: '✨', color: '#8D99AE' },
]

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]]

// biome-ignore format: une ligne par sujet, plus lisible
export const SUBJECTS: readonly Subject[] = [
  // Animaux
  { id: 'lion', category: 'animals', label: 'Lion', emoji: '🦁', color: '#F2A93B', aliases: ['lions', 'lionne'] },
  { id: 'leopard', category: 'animals', label: 'Léopard', emoji: '🐆', color: '#D9822B', aliases: ['leopards'] },
  { id: 'guepard', category: 'animals', label: 'Guépard', emoji: '🐆', color: '#F4D35E', aliases: ['cheetah', 'cheetahs'] },
  { id: 'elephant', category: 'animals', label: 'Éléphant', emoji: '🐘', color: '#8D99AE', aliases: ['elephants'] },
  { id: 'buffle', category: 'animals', label: 'Buffle', emoji: '🐃', color: '#6B4F3A', aliases: ['buffalo', 'buffalos', 'buffles'] },
  { id: 'rhinoceros', category: 'animals', label: 'Rhinocéros', emoji: '🦏', color: '#A3A3A3', aliases: ['rhino', 'rhinos'] },
  { id: 'hippopotame', category: 'animals', label: 'Hippopotame', emoji: '🦛', color: '#C98BB9', aliases: ['hippo', 'hippos'] },
  { id: 'girafe', category: 'animals', label: 'Girafe', emoji: '🦒', color: '#E76F51', aliases: ['girafes', 'giraffe', 'giraffes'] },
  // Zèbre : noir et blanc en alternance dans le feu d'artifice (géré par l'app).
  { id: 'zebre', category: 'animals', label: 'Zèbre', emoji: '🦓', color: '#F5F5F5', aliases: ['zebra', 'zebras', 'zebres'] },
  { id: 'gnou', category: 'animals', label: 'Gnou', emoji: '🐂', color: '#5C677D', aliases: ['wildebeest', 'gnous'] },
  { id: 'antilope', category: 'animals', label: 'Antilope / gazelle / impala', emoji: '🦌', color: '#DDA15E', aliases: ['impala', 'impalas', 'antelope', 'gazelle'] },
  { id: 'phacochere', category: 'animals', label: 'Phacochère', emoji: '🐗', color: '#A0522D', aliases: ['warthog', 'warthogs'] },
  { id: 'hyene', category: 'animals', label: 'Hyène', emoji: '🐕', color: '#B5A27A', aliases: ['hyena', 'hyenas'] },
  { id: 'lycaon', category: 'animals', label: 'Lycaon (chien sauvage)', emoji: '🐕', color: '#7F5539', aliases: ['wild dog', 'wilddog', 'wilddogs'] },
  { id: 'singe', category: 'animals', label: 'Singe / babouin', emoji: '🐒', color: '#8B5E3C', aliases: ['baboon', 'baboons', 'monkey', 'monkeys', 'babouin', 'singes'] },
  { id: 'nyala', category: 'animals', label: 'Nyala / koudou', emoji: '🦌', color: '#3D405B', aliases: ['nyalas', 'kudu', 'kudus', 'koudou'] },
  { id: 'crocodile', category: 'animals', label: 'Crocodile', emoji: '🐊', color: '#4F772D', aliases: ['crocodiles', 'croco'] },
  { id: 'suricate', category: 'animals', label: 'Suricate / mangouste', emoji: '🦦', color: '#D4A373', aliases: ['meerkat', 'meerkats', 'mongoose'] },
  { id: 'autruche', category: 'animals', label: 'Autruche', emoji: '🪶', color: '#3D3D3D', aliases: ['ostrich', 'ostriches'] },
  { id: 'flamant', category: 'animals', label: 'Flamant', emoji: '🦩', color: '#FF8FAB', aliases: ['flamingo', 'flamingos'] },
  { id: 'rapace', category: 'animals', label: 'Rapaces (aigle, vautour)', emoji: '🦅', color: '#6D4C41', aliases: ['eagle', 'eagles', 'vulture', 'vultures'] },
  { id: 'oiseau', category: 'animals', label: 'Autres oiseaux', emoji: '🐦', color: '#2EC4B6', aliases: ['bird', 'birds', 'oiseaux'] },
  { id: 'domestique', category: 'animals', label: 'Animaux domestiques', emoji: '🐄', color: '#90BE6D', aliases: ['cow', 'cows', 'goat', 'goats'] },

  // Paysages
  { id: 'savane', category: 'landscapes', label: 'Savane', emoji: '🌾', color: '#C9A227' },
  { id: 'desert', category: 'landscapes', label: 'Désert', emoji: '🏜️', color: '#E0A458' },
  { id: 'montagne', category: 'landscapes', label: 'Montagne', emoji: '⛰️', color: '#6C757D', aliases: ['canyon'] },
  { id: 'foret', category: 'landscapes', label: 'Forêt', emoji: '🌳', color: '#2D6A4F' },
  { id: 'riviere', category: 'landscapes', label: 'Lac et rivière', emoji: '🏞️', color: '#3A86FF', aliases: ['river', 'lake'] },
  { id: 'cote', category: 'landscapes', label: 'Plage et côte', emoji: '🏖️', color: '#48CAE4', aliases: ['beach'] },
  { id: 'ville', category: 'landscapes', label: 'Ville et village', emoji: '🏘️', color: '#B56576', aliases: ['city', 'village'] },
  { id: 'ciel', category: 'landscapes', label: 'Ciel et coucher de soleil', emoji: '🌅', color: '#FF7B54', aliases: ['sunset', 'sunrise'] },

  // Humains
  { id: 'portrait', category: 'humans', label: 'Portrait', emoji: '🙂', color: '#E76F51' },
  { id: 'groupe', category: 'humans', label: 'Groupe', emoji: '👥', color: '#F4A261' },
  { id: 'enfants', category: 'humans', label: 'Enfants', emoji: '🧒🏾', color: '#FFB703' },
  { id: 'compagnons', category: 'humans', label: 'Compagnons de voyage', emoji: '🎒', color: '#FB8500' },
  { id: 'selfie', category: 'humans', label: 'Selfie', emoji: '🤳', color: '#E63946' },

  // Scènes de vie
  { id: 'marche', category: 'life', label: 'Marché', emoji: '🧺', color: '#9C6644', aliases: ['market'] },
  { id: 'artisanat', category: 'life', label: 'Artisanat et travail', emoji: '🪡', color: '#7F4F24' },
  { id: 'fete', category: 'life', label: 'Danse et fête', emoji: '💃🏾', color: '#D62828' },
  { id: 'repas', category: 'life', label: 'Repas', emoji: '🍲', color: '#BC6C25' },
  { id: 'transport', category: 'life', label: 'Transport et route', emoji: '🚙', color: '#495057' },
]

/** Découpe un nom de dossier en mots simples (sans accents ni majuscules). */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
}

/**
 * Sujets cités dans un nom de dossier, par exemple « 2024_10_15_EC Lions Zebra » → lion, zèbre.
 * Ce ne sont que des suggestions : jamais des tags posés d'office.
 */
export function subjectsFromFolder(folder: string): string[] {
  const folderWords = words(folder)
  const joined = ` ${folderWords.join(' ')} `
  const found: string[] = []
  for (const subject of SUBJECTS) {
    const names = [subject.id, subject.label, ...(subject.aliases ?? [])].map((name) => words(name).join(' '))
    if (names.some((name) => name !== '' && joined.includes(` ${name} `))) found.push(subject.id)
  }
  return found
}
