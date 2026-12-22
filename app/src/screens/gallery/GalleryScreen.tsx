import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  LibraryChip,
  LibraryFolder,
  LibraryGroup,
  LibraryOverviewResponse,
  LibraryPhoto,
  TagsResponse,
} from '../../../shared/api'
import { CATEGORIES, type Subject } from '../../../shared/catalog'
import { apiGet } from '../../lib/api'
import {
  fetchPhotos,
  folderColor,
  folderPhotosUrl,
  foldersOf,
  forgetPhotos,
  GROUPS,
  inkFor,
} from '../../lib/library'
import { photoDate, photoPlace } from '../../lib/photoContext'
import { record } from '../../lib/sortSession'
import { useHistory } from '../../lib/useHistory'
import { useTopColor } from '../../lib/usePageColor'
import { ChevronLeftIcon, SearchIcon } from '../settings/SettingsIcons'
import { duration, Flip, gsap, reducedMotion, SPRING } from './motion'
import { type PanelSource, PhotoPanel } from './PhotoPanel'
import { openViewer, type PhotoInfo, type ViewerAction, type ViewerGrid } from './viewer'

export type GalleryTab = 'folders' | 'all' | 'rejected'

type Open = { folder: LibraryFolder; color: string; ink: 'dark' | 'light'; state: Flip.FlipState | null }

/** Des photos ouvertes depuis une étiquette, par-dessus la grille où l'on était. */
type Trail = {
  id: string
  source: PanelSource
  title: string
  eyebrow: string
  color?: string
  ink?: 'dark' | 'light'
  chips?: LibraryChip[]
}

const TABS = [
  ['folders', 'Dossiers'],
  ['all', 'Toutes'],
  ['rejected', 'Écartées'],
] as const

/** Les dossiers de la dernière visite : la pile s'affiche tout de suite, puis se met à jour. */
let lastOverview: LibraryOverviewResponse | null = null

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
  onRestore,
  initialTab = 'folders',
  initialSubject,
}: {
  onClose: () => void
  /** Retrier une photo : elle repasse en tête du tri. */
  onReopen: (photo: LibraryPhoto) => void
  /** Une photo vient de sortir de la corbeille (l'écran de tri ouvert derrière la reprend). */
  onRestore?: (photo: LibraryPhoto) => void
  initialTab?: GalleryTab
  /** Ouvrir directement le dossier de ce sujet (un animal touché sur l'accueil des îles). */
  initialSubject?: Subject
}) {
  const [tab, setTab] = useState<GalleryTab>(initialTab)
  const [group, setGroup] = useState<LibraryGroup>('subject')
  const [search, setSearch] = useState('')
  const [overview, setOverview] = useState<LibraryOverviewResponse | null>(lastOverview)
  const [error, setError] = useState(false)
  const [tags, setTags] = useState<TagsResponse['tags']>([])
  const [open, setOpen] = useState<Open | null>(null)
  // La barre de l'heure prend la couleur du dossier ouvert (retour du 13/12).
  // Le haut de l'iPhone reste noir : la carte du dossier flotte en dessous (retour du 13/12).
  useTopColor('var(--bg)')
  const [version, setVersion] = useState(0)
  const [trail, setTrail] = useState<Trail[]>([])
  const { remove: removeFromHistory } = useHistory()
  const root = useRef<HTMLElement>(null)
  const tabsRef = useRef<HTMLElement>(null)
  /** Le dossier qui se referme : d'où part la carte qui reprend sa place dans la pile. */
  const closing = useRef<{ id: string; state: Flip.FlipState } | null>(null)
  const previousTab = useRef<GalleryTab | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: on recharge aussi après un geste (version).
  useEffect(() => {
    let live = true
    apiGet<LibraryOverviewResponse>('/api/library')
      .then((body) => {
        if (!live) return
        lastOverview = body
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
      if (trail.length > 0) closeTrail()
      else if (open) closeFolder()
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // La carte touchée grandit jusqu'à devenir l'en-tête du dossier (comme la vidéo de référence) ;
  // à la fermeture, l'en-tête rétrécit et redevient sa carte dans la pile.
  useLayoutEffect(() => {
    const scope = root.current
    if (!scope) return
    const cardOf = (id: string) =>
      scope.querySelector<HTMLElement>(`.folder-card[data-flip-id="${CSS.escape(id)}"]`)
    const cards = [...scope.querySelectorAll<HTMLElement>('.stack-cards .folder-card')]
    const time = duration(0.55)

    if (open?.state) {
      const id = flipIdOf(open.folder)
      const head = scope.querySelector<HTMLElement>(`.panel-head[data-flip-id="${CSS.escape(id)}"]`)
      if (!head) return
      const card = cardOf(id)
      // Les autres cartes s'écartent : celles du dessus montent, celles du dessous tombent.
      if (card) {
        const at = cards.indexOf(card)
        gsap.set(card, { opacity: 0 })
        gsap.to(cards.slice(0, at), { y: -90, opacity: 0, duration: time * 0.7, ease: 'power2.in' })
        gsap.to(cards.slice(at + 1), {
          y: window.innerHeight * 0.75,
          opacity: 0,
          duration: time * 0.9,
          ease: 'power2.in',
          stagger: 0.035,
        })
      }
      Flip.from(open.state, { targets: head, duration: time, ease: SPRING })
      gsap.from(head.querySelector('.panel-title'), {
        scale: 30 / 44,
        y: -26,
        transformOrigin: '0 0',
        duration: time,
        ease: SPRING,
        clearProps: 'transform',
      })
      gsap.from(head.querySelectorAll('.panel-top, .panel-stats, .panel-chips'), {
        opacity: 0,
        y: 14,
        duration: time * 0.7,
        delay: time * 0.4,
        stagger: 0.05,
        ease: 'power2.out',
        clearProps: 'opacity,transform',
      })
      const panel = head.parentElement
      if (panel)
        gsap.fromTo(
          panel,
          { backgroundColor: 'rgba(0, 0, 0, 0)' },
          { backgroundColor: 'rgba(0, 0, 0, 1)', duration: time * 0.8, clearProps: 'backgroundColor' },
        )
      return
    }

    const closed = closing.current
    if (!open && closed) {
      closing.current = null
      const card = cardOf(closed.id)
      if (card) {
        gsap.set(card, { opacity: 1 })
        Flip.from(closed.state, { targets: card, duration: time, ease: SPRING, scale: true })
        gsap.from(card.children, {
          opacity: 0,
          duration: time * 0.5,
          delay: time * 0.45,
          clearProps: 'opacity',
        })
      }
      gsap.to(
        cards.filter((other) => other !== card),
        { y: 0, opacity: 1, duration: time, ease: SPRING, stagger: 0.02, clearProps: 'transform,opacity' },
      )
    }
  }, [open])

  const openFolder = (folder: LibraryFolder, color: string, card: HTMLElement) => {
    void fetchPhotos(folderPhotosUrl(folder.group, folder.key)).catch(() => undefined)
    setOpen({ folder, color, ink: inkFor(color), state: Flip.getState(card) })
  }

  /** Refermer : on note d'où part l'en-tête (même tiré par le doigt), puis la pile revient. */
  const closeFolder = () => {
    const scope = root.current
    if (!open || !scope) return
    const id = flipIdOf(open.folder)
    const head = scope.querySelector<HTMLElement>(`.panel-head[data-flip-id="${CSS.escape(id)}"]`)
    const panel = head?.parentElement
    if (head && panel) {
      // Dossier défilé loin : c'est tout l'écran qui redevient la carte.
      const from = panel.scrollTop > head.offsetHeight * 0.6 ? panel : head
      if (from === panel) {
        head.removeAttribute('data-flip-id')
        panel.dataset.flipId = id
      }
      closing.current = { id, state: Flip.getState(from) }
    }
    setOpen(null)
  }

  // « Ranger par » : les cartes sont redistribuées comme un jeu de cartes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on redistribue quand la pile change de rangement.
  useLayoutEffect(() => {
    const scope = root.current
    if (!scope || tab !== 'folders' || !overview) return
    const cards = [...scope.querySelectorAll<HTMLElement>('.stack-cards .folder-card')].slice(0, 8)
    if (cards.length === 0) return
    gsap.fromTo(
      cards,
      { y: 110, rotation: (index: number) => (index % 2 ? 3 : -3), opacity: 0 },
      {
        y: 0,
        rotation: 0,
        opacity: 1,
        duration: duration(0.6),
        ease: SPRING,
        stagger: reducedMotion() ? 0 : 0.06,
        clearProps: 'transform,opacity',
      },
    )
  }, [group, tab, overview === null])

  // Barre du bas : la pastille blanche glisse vers l'onglet choisi, et l'écran arrive du bon côté.
  useLayoutEffect(() => {
    const bar = tabsRef.current
    const pill = bar?.querySelector<HTMLElement>('.gallery-tabs-pill')
    const active = bar?.querySelector<HTMLElement>('button.is-on')
    const first = previousTab.current === null
    if (pill && active)
      gsap.to(pill, {
        x: active.offsetLeft,
        width: active.offsetWidth,
        duration: first ? 0 : duration(0.45),
        ease: SPRING,
      })
    const before = previousTab.current
    previousTab.current = tab
    if (first || before === tab) return
    const screen = root.current?.querySelector<HTMLElement>(':scope > .stack, :scope > .panel')
    const direction = tabIndex(tab) > tabIndex(before ?? tab) ? 1 : -1
    if (screen)
      gsap.fromTo(
        screen,
        { x: 36 * direction, opacity: 0 },
        { x: 0, opacity: 1, duration: duration(0.35), ease: 'power2.out', clearProps: 'transform,opacity' },
      )
  }, [tab])

  // Pendant qu'on regarde la pile, les premiers dossiers se préparent : ils s'ouvriront pleins.
  useEffect(() => {
    if (!overview || tab !== 'folders') return
    const timer = setTimeout(() => {
      for (const folder of foldersOf(overview.folders, group, '').slice(0, 6))
        void fetchPhotos(folderPhotosUrl(folder.group, folder.key)).catch(() => undefined)
    }, 1200)
    return () => clearTimeout(timer)
  }, [overview, group, tab])

  const tagById = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags])
  /** Toucher une étiquette : ses photos s'ouvrent par-dessus, et « retour » ramène ici. */
  const follow = (next: Trail) => {
    // Déjà ouvert plus bas : on y revient, au lieu d'empiler deux fois les mêmes photos.
    if (open && next.id === flipIdOf(open.folder)) return setTrail([])
    setTrail((before) => {
      const known = before.findIndex((step) => step.id === next.id)
      return known >= 0 ? before.slice(0, known + 1) : [...before, next]
    })
  }
  const followFolder = (group: LibraryGroup, key: string): (() => void) | undefined => {
    const folder = overview?.folders.find((f) => f.group === group && f.key === key)
    if (!overview || !folder) return undefined
    const color = folderColor(folder, foldersOf(overview.folders, group, '').indexOf(folder))
    return () =>
      follow({
        id: flipIdOf(folder),
        source: { status: 'sorted', group, key },
        title: folder.label,
        eyebrow: GROUPS.find((g) => g.id === group)?.one ?? '',
        color,
        ink: inkFor(color),
      })
  }
  const closeTrail = () => {
    const panel = root.current?.querySelector<HTMLElement>('.trail:last-of-type')
    const id = trail.at(-1)?.id
    const drop = () => setTrail((before) => before.filter((step) => step.id !== id))
    if (!panel) return drop()
    gsap.to(panel, {
      x: window.innerWidth,
      duration: duration(0.28),
      ease: 'power2.in',
      onComplete: drop,
    })
  }

  // Les photos d'une étiquette arrivent de la droite, comme une page de plus.
  const depth = useRef(0)
  useLayoutEffect(() => {
    const deeper = trail.length > depth.current
    depth.current = trail.length
    const panel = root.current?.querySelector<HTMLElement>('.trail:last-of-type')
    if (deeper && panel)
      gsap.from(panel, {
        x: reducedMotion() ? 0 : window.innerWidth * 0.3,
        opacity: 0,
        duration: duration(0.38),
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
  }, [trail])

  const describe = (photo: LibraryPhoto): PhotoInfo => {
    const tagChips = photo.tagIds.flatMap((id) => {
      const tag = tagById.get(id)
      if (!tag || tag.hidden) return []
      const open = followFolder('subject', id) ?? followFolder('tag', id)
      return [{ label: tag.label, color: tag.color ?? '#8D99AE', open }]
    })
    const category = CATEGORIES.find((c) => c.id === photo.category)?.label
    const sharpness = photo.sharpness ? SHARPNESS[photo.sharpness] : undefined
    const love = photo.love ? LOVES[photo.love] : undefined
    return {
      title: photoPlace(photo),
      date: photoDate(photo).toLowerCase(),
      chips: [
        ...tagChips,
        // La catégorie ne sert que si aucun sujet ne la précise (« Lion » dit déjà « Animaux »).
        ...(category && tagChips.length === 0 ? [{ label: category }] : []),
        ...(love
          ? [{ label: love, icon: 'star' as const, open: followFolder('love', String(photo.love)) }]
          : []),
        ...photo.usages
          .filter((usage) => usage !== 'archive')
          .map((usage) => ({
            label: usage === 'expo' ? 'Expo' : 'Insta',
            open: followFolder('usage', usage),
          })),
        ...(sharpness
          ? [
              {
                label: sharpness,
                open:
                  photo.sharpness === 3
                    ? () =>
                        follow({
                          id: 'chip:sharp',
                          source: { status: 'sorted' },
                          title: 'Toutes les photos',
                          eyebrow: 'Netteté',
                          chips: ['sharp'],
                        })
                    : undefined,
              },
            ]
          : []),
      ],
    }
  }

  const changed = () => {
    forgetPhotos()
    setVersion((v) => v + 1)
  }
  const keptActions: ViewerAction[] = [
    { label: 'Retrier', icon: 'resort', run: (photo) => onReopen(photo) },
    {
      label: 'Écarter',
      icon: 'reject',
      danger: true,
      run: (photo) => {
        record({ type: 'photo.reject', photoId: photo.id })
        changed()
      },
    },
  ]
  const rejectedActions: ViewerAction[] = [
    {
      label: 'Remettre dans le tri',
      icon: 'restore',
      run: (photo) => {
        record({ type: 'photo.restore', photoId: photo.id })
        removeFromHistory(photo.id)
        onRestore?.(photo)
        changed()
      },
    },
  ]

  const onOpenPhoto =
    (actions: ViewerAction[], share = false) =>
    (photos: LibraryPhoto[], index: number, grid: ViewerGrid) =>
      openViewer({ photos, index, grid, describe, actions, share })

  // Un animal de l'île mène droit à son dossier, même vide ; « retour » revient à l'île (Codex, 18/12).
  if (initialSubject) {
    const color = initialSubject.color
    return (
      <main className="gallery gallery-open">
        <PhotoPanel
          source={{ status: 'sorted', group: 'subject', key: initialSubject.id }}
          title={initialSubject.label}
          eyebrow="Sujet"
          color={color}
          ink={inkFor(color)}
          withChips
          version={version}
          onDragClose={onClose}
          onBack={onClose}
          onOpenPhoto={onOpenPhoto(keptActions, true)}
        />
      </main>
    )
  }

  const shown = overview ? foldersOf(overview.folders, group, search) : []
  const groupLabel = GROUPS.find((g) => g.id === group)

  return (
    <main className={`gallery ${open ? 'gallery-open' : ''}`} ref={root}>
      {tab === 'folders' && (
        <div className="stack" inert={open !== null} aria-hidden={open !== null}>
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
                    onPointerDown={() =>
                      void fetchPhotos(folderPhotosUrl(folder.group, folder.key)).catch(() => undefined)
                    }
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
          enterDelay={duration(0.3)}
          onDragClose={closeFolder}
          onBack={closeFolder}
          onOpenPhoto={onOpenPhoto(keptActions, true)}
        />
      )}

      {tab === 'all' && (
        <PhotoPanel
          source={{ status: 'sorted' }}
          title="Toutes les photos"
          eyebrow={overview ? `${overview.sorted} gardées` : ''}
          withChips
          version={version}
          onBack={onClose}
          onOpenPhoto={onOpenPhoto(keptActions, true)}
        />
      )}

      {tab === 'rejected' && (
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

      {trail.map((step, index) => (
        <div
          key={step.id}
          className="trail"
          inert={index < trail.length - 1}
          aria-hidden={index < trail.length - 1}
        >
          <PhotoPanel
            source={step.source}
            title={step.title}
            eyebrow={step.eyebrow}
            color={step.color}
            ink={step.ink}
            withChips
            initialChips={step.chips}
            version={version}
            onDragClose={closeTrail}
            onBack={closeTrail}
            onOpenPhoto={onOpenPhoto(keptActions, true)}
          />
        </div>
      ))}

      <nav
        className={`gallery-tabs ${open || trail.length > 0 ? 'is-hidden' : ''}`}
        aria-label="Galerie"
        ref={tabsRef}
      >
        <span className="gallery-tabs-pill" aria-hidden="true" />
        {TABS.map(([id, label]) => (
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
    </main>
  )
}

function tabIndex(tab: GalleryTab): number {
  return TABS.findIndex(([id]) => id === tab)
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
