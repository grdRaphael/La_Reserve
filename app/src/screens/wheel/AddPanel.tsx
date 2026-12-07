import { type ComponentProps, type CSSProperties, type ReactNode, useRef, useState } from 'react'
import type { Category, CategoryId } from '../../../shared/catalog'
import { CUSTOM_LABEL, type WheelNode } from '../../../shared/wheelConfig'
import { normalize } from '../../lib/subjectSuggestions'
import { useBallStyle } from '../../lib/useBallStyle'
import { Emoji } from '../../ui/Emoji'
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderPlusIcon,
  HelpIcon,
  ListIcon,
  PlusIcon,
  ResetIcon,
  SearchIcon,
  TagIcon,
} from '../settings/SettingsIcons'
import { type NodeLook, plural } from './nodeLook'

/** Une case qu'on peut ajouter à la roue. */
export type Chip = {
  key: string
  look: Pick<NodeLook, 'emoji' | 'label' | 'color'>
  /** La case à ajouter (créée au moment où on la pose). */
  make: () => WheelNode
  /** Déjà à cet endroit de la roue : on ne la rajoute pas. */
  here: boolean
  /** Déjà ailleurs sur la roue : l'ajouter ici la déplace. */
  elsewhere?: boolean
  /** La ligne grise sous le nom : où elle est déjà, combien de photos… */
  status: string
}

/** La première page, « Mes catégories », ou les sujets d'une catégorie. */
export type PanelPage = 'root' | 'tags' | CategoryId

/**
 * Le panneau d'ajout de « Ma roue » (retour du 07/12), sur le modèle de la page Réglages : des
 * groupes arrondis, une ligne par chose à ajouter, et une sous-page par famille de sujets.
 * Une ligne se touche (la case s'ajoute à la fin) ou se maintient puis se glisse sur la roue.
 */
export function AddPanel({
  page,
  onPage,
  title,
  warning,
  expanded,
  grabHandlers,
  tags,
  groups,
  others,
  chipHandlers,
  canAddFolder,
  onNewTag,
  onNewFolder,
  onSearch,
  onTutorial,
  onOpenList,
  onReset,
}: {
  page: PanelPage
  onPage: (page: PanelPage) => void
  title: string
  warning?: string
  expanded: boolean
  grabHandlers: ComponentProps<'button'>
  tags: Chip[]
  groups: { category: Category; chips: Chip[] }[]
  others: Chip[]
  chipHandlers: (chip: Chip) => ComponentProps<'button'>
  canAddFolder: boolean
  onNewTag: () => void
  onNewFolder: () => void
  onSearch: () => void
  /** Les lignes du bas (aide, liste, remise à zéro) : seulement dans « Ma roue ». */
  onTutorial?: () => void
  onOpenList?: () => void
  /** Absent : la roue est déjà celle de départ. */
  onReset?: () => void
}) {
  const [query, setQuery] = useState('')
  const moved = useRef(false)
  const group = groups.find(({ category }) => category.id === page)
  // Une catégorie qui n'a plus de sujet : retour à la première page.
  const current: PanelPage = page === 'tags' || group ? page : 'root'
  const go = (next: PanelPage) => {
    moved.current = true
    onPage(next)
  }
  const wanted = normalize(query.trim())
  const matches =
    current === 'root' && wanted
      ? [...tags, ...groups.flatMap(({ chips }) => chips), ...others].filter((chip) =>
          normalize(chip.look.label).includes(wanted),
        )
      : null
  const animation = !moved.current ? '' : current === 'root' ? 'is-pop' : 'is-push'

  const rows = (chips: Chip[]) =>
    chips.map((chip) => <ChipRow key={chip.key} chip={chip} handlers={chipHandlers(chip)} />)

  return (
    <>
      <header className="add-bar">
        <button
          type="button"
          className="wheel-tray-grab"
          aria-expanded={expanded}
          aria-label={expanded ? 'Réduire le panneau' : 'Agrandir le panneau'}
          {...grabHandlers}
        >
          <span className="wheel-tray-pill" aria-hidden="true" />
          <h2>{current === 'tags' ? CUSTOM_LABEL : (group?.category.label ?? title)}</h2>
        </button>
        {current !== 'root' && (
          <button
            type="button"
            className="settings-back add-back"
            aria-label="Retour"
            onClick={() => go('root')}
          >
            <ChevronLeftIcon size={20} />
          </button>
        )}
      </header>

      <div key={current} className={`settings-scroll add-scroll ${animation}`}>
        {current === 'root' && (
          <>
            <label className="add-search">
              <SearchIcon size={18} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onFocus={onSearch}
                placeholder="Chercher"
                aria-label="Chercher une bulle à ajouter"
              />
            </label>
            {warning && <p className="settings-footer add-warning">{warning}</p>}
          </>
        )}

        {matches &&
          (matches.length > 0 ? (
            <Group>{rows(matches)}</Group>
          ) : (
            <p className="settings-footer">Rien à ce nom.</p>
          ))}

        {current === 'root' && !matches && (
          <>
            <Group title="Créer">
              <MenuRow
                icon={<TagIcon />}
                tone="green"
                label="Nouvelle catégorie"
                detail="Ton propre tag"
                onClick={onNewTag}
              />
              <MenuRow
                icon={<FolderPlusIcon />}
                tone="blue"
                label="Nouveau dossier"
                detail={canAddFolder ? 'Pour ranger plusieurs bulles' : 'Pas de dossier plus profond ici'}
                disabled={!canAddFolder}
                onClick={onNewFolder}
              />
            </Group>

            <Group title="Ajouter">
              <MenuRow
                ball={{ emoji: '🏷️', color: '#9D7BD8' }}
                label={CUSTOM_LABEL}
                detail={tags.length > 0 ? plural(tags.length, 'tag') : 'Aucune pour l’instant'}
                chevron
                onClick={() => go('tags')}
              />
              {groups.map(({ category, chips }) => (
                <MenuRow
                  key={category.id}
                  ball={category}
                  label={category.label}
                  detail={plural(chips.length, 'sujet')}
                  chevron
                  onClick={() => go(category.id)}
                />
              ))}
            </Group>

            <Group title="Autres bulles">{rows(others)}</Group>

            {onTutorial && onOpenList && (
              <Group title="Ma roue">
                <MenuRow
                  icon={<HelpIcon />}
                  tone="gray"
                  label="Comment ça marche"
                  chevron
                  onClick={onTutorial}
                />
                <MenuRow icon={<ListIcon />} tone="gray" label="Voir en liste" chevron onClick={onOpenList} />
                <MenuRow
                  icon={<ResetIcon />}
                  tone="red"
                  label="Remettre la roue de départ"
                  disabled={!onReset}
                  onClick={() => onReset?.()}
                />
              </Group>
            )}
          </>
        )}

        {current === 'tags' && (
          <>
            <Group>
              <MenuRow icon={<PlusIcon />} tone="green" label="Nouvelle catégorie" onClick={onNewTag} />
            </Group>
            {tags.length > 0 && <Group>{rows(tags)}</Group>}
          </>
        )}

        {group && <Group>{rows(group.chips)}</Group>}
      </div>
    </>
  )
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      {title && <h3 className="settings-group-title">{title}</h3>}
      <div className="settings-list">{children}</div>
    </section>
  )
}

/** La bulle de la roue en miniature, devant sa ligne. */
function Ball({ emoji, color }: { emoji: string; color: string }) {
  const ball = useBallStyle()
  return (
    <span
      className={`settings-icon add-ball ball ball-${ball}`}
      style={{ '--item-color': color } as CSSProperties}
      aria-hidden="true"
    >
      <Emoji char={emoji} className="fan-emoji" />
    </span>
  )
}

function ChipRow({ chip, handlers }: { chip: Chip; handlers: ComponentProps<'button'> }) {
  return (
    <button
      type="button"
      className={chip.here ? 'settings-row is-button add-row here' : 'settings-row is-button add-row'}
      disabled={chip.here}
      {...handlers}
    >
      <Ball emoji={chip.look.emoji} color={chip.look.color} />
      <span className="settings-text">
        <span className="settings-label">{chip.look.label}</span>
        {chip.status && <span className="settings-detail">{chip.status}</span>}
      </span>
      <span className={chip.elsewhere ? 'add-mark is-move' : 'add-mark'} aria-hidden="true">
        {chip.here ? <CheckIcon size={18} /> : <PlusIcon size={18} />}
      </span>
    </button>
  )
}

function MenuRow({
  icon,
  tone,
  ball,
  label,
  detail,
  chevron,
  disabled,
  onClick,
}: {
  icon?: ReactNode
  tone?: 'green' | 'blue' | 'gray' | 'red'
  ball?: { emoji: string; color: string }
  label: string
  detail?: string
  chevron?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className="settings-row is-button" disabled={disabled} onClick={onClick}>
      {ball ? (
        <Ball emoji={ball.emoji} color={ball.color} />
      ) : (
        <span className={`settings-icon is-${tone}`} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="settings-text">
        <span className="settings-label">{label}</span>
        {detail && <span className="settings-detail">{detail}</span>}
      </span>
      {chevron && (
        <span className="settings-chevron" aria-hidden="true">
          <ChevronRightIcon size={18} />
        </span>
      )}
    </button>
  )
}
