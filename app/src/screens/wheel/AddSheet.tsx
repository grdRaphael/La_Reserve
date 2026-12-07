import { type CSSProperties, type PointerEvent as ReactPointerEvent, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Category, CategoryId } from '../../../shared/catalog'
import { CUSTOM_LABEL, type WheelConfig } from '../../../shared/wheelConfig'
import { normalize } from '../../lib/subjectSuggestions'
import { capturePointer } from '../../lib/swipe'
import { ChevronLeftIcon, SearchIcon } from '../settings/SettingsIcons'
import { plural } from './nodeLook'
import { Ball, Group, Mark, MenuRow } from './rows'

/** Une bulle qu'on peut ajouter au dossier ouvert, ou en enlever. */
export type Chip = {
  key: string
  look: { emoji: string; label: string; color: string; folder?: boolean }
  /** Déjà dans le dossier ouvert : « − » l'enlève. */
  here: boolean
  /** N'a qu'une place (« Mes tags », « Chercher ») et elle est ailleurs : l'ajouter ici la déplace. */
  moves: boolean
  /** Déjà quelque part sur la roue, ici ou ailleurs. */
  placed: boolean
  photos: number
  /** La ligne grise sous le nom : où elle est déjà, combien de photos… */
  status: string
  add: () => WheelConfig
  remove: () => WheelConfig
}

/** La première page, « Mes tags », ou les tags d'un thème. */
type Page = 'root' | 'tags' | CategoryId

/** Hauteurs de la feuille, en part de l'écran. */
const OPEN = 0.6
const FULL = 0.9
/** Tirée de plus que ça (px), la feuille change de hauteur ou se ferme. */
const PULL = 60

/**
 * « Ajouter » (retour du 07/12) : une feuille par-dessus la roue, sur le modèle de la page
 * Réglages. « + » vert ajoute dans le dossier ouvert, « − » rouge enlève. On la tire vers le
 * haut pour l'agrandir, vers le bas pour la fermer.
 */
export function AddSheet({
  title,
  tags,
  groups,
  folders,
  others,
  flat = false,
  onAdd,
  onRemove,
  onClose,
}: {
  title: string
  tags: Chip[]
  groups: { category: Category; chips: Chip[] }[]
  folders: Chip[]
  others: Chip[]
  /** Tous les tags à la suite, en grand, par-dessus « Dossiers et tags ». */
  flat?: boolean
  onAdd: (chip: Chip) => void
  onRemove: (chip: Chip) => void
  onClose: () => void
}) {
  const [page, setPage] = useState<Page>('root')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(flat)
  const [pull, setPull] = useState<number | null>(null)
  const start = useRef<number | null>(null)
  const moved = useRef(false)

  const settle = (dy: number) => {
    start.current = null
    setPull(null)
    if (dy > PULL) {
      if (expanded && dy < window.innerHeight * 0.4) setExpanded(false)
      else onClose()
    } else if (dy < -PULL) setExpanded(true)
    else if (Math.abs(dy) < 5) setExpanded(!expanded)
  }

  const group = groups.find(({ category }) => category.id === page)
  // Un thème qui n'a plus de tag : retour à la première page.
  const current: Page = page === 'tags' || group ? page : 'root'
  const go = (next: Page) => {
    moved.current = true
    setPage(next)
  }
  const wanted = normalize(query.trim())
  const matches =
    current === 'root' && wanted
      ? [...tags, ...groups.flatMap(({ chips }) => chips), ...folders, ...others].filter((chip) =>
          normalize(chip.look.label).includes(wanted),
        )
      : null
  const animation = !moved.current ? '' : current === 'root' ? 'is-pop' : 'is-push'

  const rows = (chips: Chip[]) =>
    chips.map((chip) => {
      const toggle = () => (chip.here ? onRemove(chip) : onAdd(chip))
      return (
        <div key={chip.key} className={chip.here ? 'settings-row add-row here' : 'settings-row add-row'}>
          <Mark on={chip.here} label={chip.look.label} onClick={toggle} />
          <button type="button" className="add-row-main" tabIndex={-1} onClick={toggle}>
            <Ball {...chip.look} />
            <span className="settings-text">
              <span className="settings-label">{chip.look.label}</span>
              {chip.status && <span className="settings-detail">{chip.status}</span>}
            </span>
          </button>
        </div>
      )
    })

  return createPortal(
    <div className={flat ? 'add-sheet-layer is-over' : 'add-sheet-layer'}>
      <button type="button" className="add-sheet-out" aria-label="Fermer" onClick={onClose} />
      <section
        className={pull === null ? 'add-sheet' : 'add-sheet pulling'}
        style={
          {
            '--sheet-h': `${(expanded ? FULL : OPEN) * 100}dvh`,
            '--pull': `${pull ?? 0}px`,
          } as CSSProperties
        }
        role="dialog"
        aria-label={title}
      >
        <header className="add-bar">
          <button
            type="button"
            className="add-grab"
            aria-expanded={expanded}
            aria-label={expanded ? 'Réduire le panneau' : 'Agrandir le panneau'}
            onPointerDown={(event: ReactPointerEvent<HTMLElement>) => {
              capturePointer(event)
              start.current = event.clientY
            }}
            onPointerMove={(event: ReactPointerEvent<HTMLElement>) => {
              if (start.current !== null) setPull(event.clientY - start.current)
            }}
            onPointerUp={(event: ReactPointerEvent<HTMLElement>) => {
              if (start.current !== null) settle(event.clientY - start.current)
            }}
            onPointerCancel={() => {
              start.current = null
              setPull(null)
            }}
          >
            <span className="add-pill" aria-hidden="true" />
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
            <label className="add-search">
              <SearchIcon size={18} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onFocus={() => setExpanded(true)}
                placeholder="Chercher un tag"
                aria-label="Chercher un tag à ajouter"
              />
            </label>
          )}

          {matches &&
            (matches.length > 0 ? (
              <Group>{rows(matches)}</Group>
            ) : (
              <p className="settings-footer">Rien à ce nom.</p>
            ))}

          {flat && !matches && (
            <>
              {tags.length > 0 && <Group title={CUSTOM_LABEL}>{rows(tags)}</Group>}
              {groups.map(({ category, chips }) => (
                <Group key={category.id} title={category.label}>
                  {rows(chips)}
                </Group>
              ))}
            </>
          )}

          {current === 'root' && !flat && !matches && (
            <>
              <Group title="Tags">
                <MenuRow
                  ball={{ emoji: '🏷️', color: '#9D7BD8' }}
                  label={CUSTOM_LABEL}
                  detail={tags.length > 0 ? plural(tags.length, 'tag') : 'Aucun pour l’instant'}
                  chevron
                  onClick={() => go('tags')}
                />
                {groups.map(({ category, chips }) => (
                  <MenuRow
                    key={category.id}
                    ball={category}
                    label={category.label}
                    detail={plural(chips.length, 'tag')}
                    chevron
                    onClick={() => go(category.id)}
                  />
                ))}
              </Group>
              {folders.length > 0 && <Group title="Dossiers hors de la roue">{rows(folders)}</Group>}
              <Group title="Autres bulles">{rows(others)}</Group>
            </>
          )}

          {current === 'tags' &&
            (tags.length > 0 ? (
              <Group>{rows(tags)}</Group>
            ) : (
              <p className="settings-footer">
                Aucun tag à toi pour l’instant : « + », puis « Créer un tag ».
              </p>
            ))}
          {group && <Group>{rows(group.chips)}</Group>}
        </div>
      </section>
    </div>,
    document.body,
  )
}
