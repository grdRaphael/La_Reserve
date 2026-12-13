import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  LibraryFolder,
  LibraryGroup,
  LibraryOverviewResponse,
  LibraryPhoto,
  TagsResponse,
} from '../../../shared/api'
import { CATEGORIES } from '../../../shared/catalog'
import { apiGet } from '../../lib/api'
import { folderColor, foldersOf, GROUPS, inkFor } from '../../lib/library'
import { photoContext } from '../../lib/photoContext'
import { record } from '../../lib/sortSession'
import { useHistory } from '../../lib/useHistory'
import { ChevronLeftIcon, SearchIcon } from '../settings/SettingsIcons'
import { PhotoPanel } from './PhotoPanel'
import { openViewer, type ViewerAction } from './viewer'

gsap.registerPlugin(Flip)

export type GalleryTab = 'folders' | 'all' | 'rejected'

type Open = { folder: LibraryFolder; color: string; ink: 'dark' | 'light'; state: Flip.FlipState | null }

const LOVES: Record<number, string> = { 1: 'Nulle', 2: 'Bof', 3: 'Belle', 4: 'Waouh' }
const SHARPNESS: Record<number, string> = { 1: 'Floue', 2: 'Légèrement floue', 3: 'Nette' }

/**
 * La galerie des photos triées (direction D, retour du 13/12) : les dossiers en pile de cartes
 * de couleur, un dossier qui s'ouvre en grand, toutes les photos, et les écartées.
 * « On joue en couleur, on range en noir » : les cartes sont en couleur, les photos sur du noir.
 */
export function GalleryScreen({
  onClose,
  onReopen,
  initialTab = 'folders',
}: {
  onClose: () => void
  /** Retrier une photo : elle repasse en tête du tri. */
  onReopen: (photo: LibraryPhoto) => void
  initialTab?: GalleryTab
}) {
  const [tab, setTab] = useState<GalleryTab>(initialTab)
  const [group, setGroup] = useState<LibraryGroup>('subject')
  const [search, setSearch] = useState('')
  const [overview, setOverview] = useState<LibraryOverviewResponse | null>(null)
  const [error, setError] = useState(false)
  const [tags, setTags] = useState<TagsResponse['tags']>([])
  const [open, setOpen] = useState<Open | null>(null)
  const [version, setVersion] = useState(0)
  const { remove: removeFromHistory } = useHistory()
  const root = useRef<HTMLElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: on recharge aussi après un geste (version).
  useEffect(() => {
    let live = true
    apiGet<LibraryOverviewResponse>('/api/library')
      .then((body) => {
        if (!live) return
        setOverview(body)
        setError(false)
      })
      .catch(() => live && setError(true))
    return () => {
      live = false
    }
  }, [version])

  useEffect(() => {
    apiGet<TagsResponse>('/api/tags')
      .then((body) => setTags(body.tags))
      .catch(() => undefined)
  }, [])

  // Échap ferme le dossier, puis la galerie (sur l'ordinateur).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('.pswp')) return
      if (open) setOpen(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // La carte touchée grandit jusqu'à devenir l'en-tête du dossier (comme la vidéo de référence).
  useLayoutEffect(() => {
    if (!open?.state) return
    const id = flipIdOf(open.folder)
    const target = root.current?.querySelector(`.panel-head[data-flip-id="${CSS.escape(id)}"]`)
    if (!target) return
    Flip.from(open.state, { targets: target, duration: 0.5, ease: 'power3.inOut' })
    // Les photos arrivent une fois la carte devenue l'en-tête : jamais par-dessus.
    gsap.fromTo(
      '.gallery-open .panel-body',
      { opacity: 0, y: 48 },
      { opacity: 1, y: 0, duration: 0.4, delay: 0.38, ease: 'power2.out', clearProps: 'transform' },
    )
  }, [open])

  const openFolder = (folder: LibraryFolder, color: string, card: HTMLElement) => {
    const state = Flip.getState(card)
    setOpen({ folder, color, ink: inkFor(color), state })
  }

  const tagById = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags])
  const describe = useCallback(
    (photo: LibraryPhoto) => {
      const lines = [
        photo.love ? `Coup de cœur : ${LOVES[photo.love]}` : null,
        photo.sharpness ? SHARPNESS[photo.sharpness] : null,
        CATEGORIES.find((c) => c.id === photo.category)?.label ?? null,
        ...photo.usages.filter((u) => u !== 'archive').map((u) => (u === 'expo' ? 'Expo' : 'Insta')),
      ].filter((line): line is string => line !== null)
      return {
        title: photoContext(photo),
        lines,
        tags: photo.tagIds.flatMap((id) => {
          const tag = tagById.get(id)
          return tag && !tag.hidden ? [{ label: tag.label, color: tag.color ?? '#8D99AE' }] : []
        }),
      }
    },
    [tagById],
  )

  const changed = () => setVersion((v) => v + 1)
  const keptActions: ViewerAction[] = [
    { label: 'Retrier', tone: 'light', run: (photo) => onReopen(photo) },
    {
      label: 'Écarter',
      tone: 'danger',
      run: (photo) => {
        record({ type: 'photo.reject', photoId: photo.id })
        changed()
      },
    },
  ]
  const rejectedActions: ViewerAction[] = [
    {
      label: 'Remettre dans le tri',
      tone: 'light',
      run: (photo) => {
        record({ type: 'photo.restore', photoId: photo.id })
        removeFromHistory(photo.id)
        changed()
      },
    },
  ]

  const onOpenPhoto =
    (actions: ViewerAction[]) =>
    (photos: LibraryPhoto[], index: number, thumbFor: (id: string) => HTMLElement | null) =>
      openViewer({ photos, index, thumbFor, describe, actions })

  const shown = overview ? foldersOf(overview.folders, group, search) : []
  const groupLabel = GROUPS.find((g) => g.id === group)

  return (
    <main className={`gallery ${open ? 'gallery-open' : ''}`} ref={root}>
      {tab === 'folders' && !open && (
        <div className="stack">
          <header className="stack-head">
            <div className="stack-top">
              <button type="button" className="glass-round" onClick={onClose} aria-label="Fermer la galerie">
                <ChevronLeftIcon size={24} />
              </button>
              <h1>Mes dossiers</h1>
            </div>
            <label className="stack-search">
              <SearchIcon size={18} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={`Chercher dans les ${groupLabel?.label.toLowerCase() ?? 'dossiers'}…`}
              />
            </label>
            <div className="stack-groups">
              {GROUPS.map((g) => (
                <button
                  type="button"
                  key={g.id}
                  className={g.id === group ? 'is-on' : ''}
                  aria-pressed={g.id === group}
                  onClick={() => setGroup(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </header>

          {error && <p className="panel-empty">Impossible de charger la galerie. Vérifie la connexion.</p>}
          {overview && shown.length === 0 && (
            <p className="panel-empty">
              {search ? 'Aucun dossier ne porte ce nom.' : 'Rien ici pour l’instant : trie quelques photos !'}
            </p>
          )}

          <ul className="stack-cards">
            {shown.map((folder, index) => {
              const color = folderColor(folder, index)
              return (
                <li key={flipIdOf(folder)}>
                  <button
                    type="button"
                    className={`folder-card is-${inkFor(color)}`}
                    style={{ '--card': color } as CSSProperties}
                    data-flip-id={flipIdOf(folder)}
                    onClick={(event) => openFolder(folder, color, event.currentTarget)}
                  >
                    <span className="folder-top">
                      <span className="folder-name">{folder.label}</span>
                      <span className="folder-meta">{folderMeta(folder)}</span>
                    </span>
                    <span className="folder-chips">
                      <span>
                        {folder.count} photo{folder.count > 1 ? 's' : ''}
                      </span>
                      {folder.wow > 0 && folder.group !== 'love' && <span>{folder.wow} Waouh</span>}
                      <span className="folder-go" aria-hidden="true">
                        <svg
                          aria-hidden="true"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        >
                          <path d="M5 12h14M13 6l6 6-6 6" />
                        </svg>
                      </span>
                    </span>
                    <span className="folder-covers" aria-hidden="true">
                      {folder.covers.map((url) => (
                        <img key={url} src={url} alt="" loading="lazy" decoding="async" />
                      ))}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {open && (
        <PhotoPanel
          source={{ status: 'sorted', group: open.folder.group, key: open.folder.key }}
          title={open.folder.label}
          eyebrow={GROUPS.find((g) => g.id === open.folder.group)?.one ?? ''}
          color={open.color}
          ink={open.ink}
          flipId={flipIdOf(open.folder)}
          withChips
          version={version}
          onBack={() => setOpen(null)}
          onOpenPhoto={onOpenPhoto(keptActions)}
        />
      )}

      {tab === 'all' && !open && (
        <PhotoPanel
          source={{ status: 'sorted' }}
          title="Toutes les photos"
          eyebrow={overview ? `${overview.sorted} gardées` : ''}
          withChips
          version={version}
          onBack={onClose}
          onOpenPhoto={onOpenPhoto(keptActions)}
        />
      )}

      {tab === 'rejected' && !open && (
        <PhotoPanel
          source={{ status: 'rejected' }}
          title="Écartées"
          eyebrow={overview ? `${overview.rejected} photo${overview.rejected > 1 ? 's' : ''}` : ''}
          withChips={false}
          version={version}
          hint="Touche une photo pour la voir en grand et la remettre dans le tri. Elles sont toutes encore sur ton disque dur."
          onBack={onClose}
          onOpenPhoto={onOpenPhoto(rejectedActions)}
        />
      )}

      {!open && (
        <nav className="gallery-tabs" aria-label="Galerie">
          {(
            [
              ['folders', 'Dossiers'],
              ['all', 'Toutes'],
              ['rejected', 'Écartées'],
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={tab === id ? 'is-on' : ''}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
    </main>
  )
}

function flipIdOf(folder: LibraryFolder): string {
  return `${folder.group}:${folder.key}`
}

const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
]

/** Le petit texte à droite du nom : le palier d'un sujet, la date d'une sortie. */
function folderMeta(folder: LibraryFolder): string {
  if (folder.group === 'subject') return folder.level ? `Palier ${folder.level}` : ''
  if (folder.group === 'outing' && folder.takenAt) {
    const date = new Date(folder.takenAt)
    if (!Number.isNaN(date.getTime()))
      return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
  }
  return ''
}
