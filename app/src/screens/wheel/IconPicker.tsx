import {
  defaultEmojiDataResolver,
  type EmojiDataResolver,
  EmojiPicker,
  type EmojiPickerListCategoryHeaderProps,
  type EmojiPickerListEmojiProps,
} from 'frimousse'
import { fluentCandidates } from '../../lib/fluentEmoji'
import { FLUENT_NAMES } from '../../lib/fluentNames'
import { Emoji } from '../../ui/Emoji'
import { SearchIcon } from '../settings/SettingsIcons'

/** Proposées d'emblée : ce qu'on photographie en voyage, et ce qui gâche une photo. */
const IDEAS = [
  ...['📁', '🏷️', '⭐', '❤️', '🦁', '🐘', '🦒', '🐾', '🪶', '🌅', '🏞️', '🌳'],
  ...['🌊', '⛰️', '🔥', '🌙', '🚙', '🏕️', '🛖', '🍽️', '🎉', '📷', '🚧', '🌫️'],
]
const IDEAS_CATEGORY = -1
/** L'ordre des familles (numéros d'Emojibase) : la nature et le voyage avant les visages. */
const ORDER = [IDEAS_CATEGORY, 3, 5, 6, 7, 4, 1, 0, 8]

const inFluent = (emoji: string) =>
  fluentCandidates(emoji).some((url) =>
    FLUENT_NAMES.has(url.slice(url.lastIndexOf('/') + 1, -'.webp'.length)),
  )

/** Toute la bibliothèque, mais seulement les icônes qui existent dans le thème de Microsoft. */
const fluentOnly: EmojiDataResolver = async (locale, options) => {
  const data = await defaultEmojiDataResolver(locale, options)
  const bare = (text: string) => text.replaceAll('️', '')
  const drawn = data.emojis.filter(({ emoji, category }) => ORDER.includes(category) && inFluent(emoji))
  const ideas = IDEAS.flatMap((idea) => {
    const found = drawn.find(({ emoji }) => bare(emoji) === bare(idea))
    return found ? [{ ...found, category: IDEAS_CATEGORY }] : []
  })
  return {
    ...data,
    emojis: [...ideas, ...drawn],
    categories: ORDER.flatMap((index) => {
      if (index === IDEAS_CATEGORY) return [{ index, label: 'Idées' }]
      const category = data.categories.find((item) => item.index === index)
      return category ? [category] : []
    }),
  }
}

function IconButton({ emoji, ...props }: EmojiPickerListEmojiProps) {
  return (
    <button type="button" {...props} className="picker-emoji" data-active={emoji.isActive || undefined}>
      <Emoji char={emoji.emoji} />
    </button>
  )
}

function Heading({ category, ...props }: EmojiPickerListCategoryHeaderProps) {
  return (
    <div {...props} className="icon-heading">
      {category.label}
    </div>
  )
}

/** La bibliothèque d'icônes (retour du 07/12) : on cherche, on touche, c'est choisi. */
export function IconPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <EmojiPicker.Root
      className="icon-picker"
      locale="fr"
      columns={6}
      resolveEmojiData={fluentOnly}
      onEmojiSelect={({ emoji }) => onPick(emoji)}
    >
      <div className="add-search">
        <SearchIcon size={18} />
        <EmojiPicker.Search
          placeholder="Chercher une icône"
          aria-label="Chercher une icône"
          autoFocus={false}
        />
      </div>
      <EmojiPicker.Viewport className="icon-viewport">
        <EmojiPicker.Loading>Chargement des icônes…</EmojiPicker.Loading>
        <EmojiPicker.Empty>Aucune icône à ce nom.</EmojiPicker.Empty>
        <EmojiPicker.List components={{ Emoji: IconButton, CategoryHeader: Heading }} />
      </EmojiPicker.Viewport>
    </EmojiPicker.Root>
  )
}
