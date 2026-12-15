import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Virtualizer, type VirtualizerHandle } from 'virtua'
import type { LibraryChip, LibraryGroup, LibraryPhoto, LibraryPhotosResponse } from '../../../shared/api'
import { CHIPS, fetchPhotos, gridItems, photosUrl, seenPhotos } from '../../lib/library'
import { ChevronLeftIcon } from '../settings/SettingsIcons'
import { StarIcon } from '../sort/Icons'
import { duration, Flip, gsap, reducedMotion, SPRING } from './motion'
import type { ViewerGrid } from './viewer'

export type PanelSource = { status: 'sorted' | 'rejected'; group?: LibraryGroup; key?: string }

type Props = {
  source: PanelSource
  title: string
  eyebrow: string
  /** Couleur de l'en-tête (dossier ouvert) ; sans couleur, l'en-tête est noir. */
  color?: string
  ink?: 'dark' | 'light'
  /** Identifiant partagé avec la carte du dossier, pour l'animation d'ouverture. */
  flipId?: string
  withChips: boolean
  /** Puces déjà choisies à l'ouverture (« Nettes », touchée sur une photo). */
  initialChips?: LibraryChip[]
  /** Un geste a changé des photos (écartée, retriée) : on recharge. */
  version: number
  hint?: ReactNode
  /** Les photos apparaissent après ce délai (le temps que la carte devienne l'en-tête). */
  enterDelay?: number
  /** Tirer le dossier vers le bas, ou depuis le bord gauche, le referme (comme l'App Store). */
  onDragClose?: () => void
  onBack: () => void
  onOpenPhoto: (photos: LibraryPhoto[], index: number, grid: ViewerGrid) => void
}

type Page = Pick<LibraryPhotosResponse, 'total' | 'counts' | 'nextOffset'> & { photos: LibraryPhoto[] }

/** Un dossier ouvert, ou « Toutes » / « Écartées » : en-tête, puces, et la grille de photos. */
export function PhotoPanel({
  source,
  title,
  eyebrow,
  color,
  ink = 'light',
  flipId,
  withChips,
  initialChips = NO_CHIPS,
  version,
  hint,
  enterDelay = 0,
  onDragClose,
  onBack,
  onOpenPhoto,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const rows = useRef<VirtualizerHandle>(null)
  const [headerHeight, setHeaderHeight] = useState(0)
  const [chips, setChips] = useState<LibraryChip[]>(initialChips)
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState(false)
  const loading = useRef(false)
  const columns = useColumns()
  /** Positions des photos avant un changement de puce : elles glissent à leur nouvelle place. */
  const beforeFilter = useRef<Flip.FlipState | null>(null)
  const revealed = useRef(false)

  const { status, group, key } = source
  const load = useCallback(
    async (offset: number, reset: boolean) => {
      if (loading.current && !reset) return
      loading.current = true
      const url = photosUrl({ status, group, key, chips, offset })
      // Déjà vue : affichée tout de suite, puis remise à jour sans attendre.
      const known = reset ? seenPhotos(url) : undefined
      if (known) setPage(known)
      try {
        const next = await fetchPhotos(url, Boolean(known))
        setPage((previous) =>
          reset || !previous ? next : { ...next, photos: [...previous.photos, ...next.photos] },
        )
        setError(false)
      } catch {
        setError(true)
      } finally {
        loading.current = false
      }
    },
    // Pas `source` : recréé à chaque affichage, il ferait recharger la grille depuis le début.
    [status, group, key, chips],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: on recharge aussi après un geste (version).
  useEffect(() => {
    void load(0, true)
  }, [load, version])

  useEffect(() => {
    const element = header.current
    if (!element) return
    const observer = new ResizeObserver(() => setHeaderHeight(element.offsetHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Les photos arrivent en cascade la première fois, et glissent à leur place quand on filtre.
  useLayoutEffect(() => {
    const root = scroller.current
    if (!root || !page) return
    const tiles = root.querySelectorAll<HTMLElement>('.panel-tile, .panel-section')
    if (!revealed.current) {
      revealed.current = true
      if (tiles.length === 0) return
      gsap.fromTo(
        tiles,
        { opacity: 0, y: 26, scale: 0.94 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: duration(0.5),
          delay: enterDelay,
          ease: SPRING,
          stagger: { each: reducedMotion() ? 0 : 0.025, from: 'start' },
          clearProps: 'opacity,transform',
        },
      )
      return
    }
    const state = beforeFilter.current
    if (!state) return
    beforeFilter.current = null
    Flip.from(state, {
      targets: root.querySelectorAll('.panel-tile'),
      duration: duration(0.5),
      ease: SPRING,
      onEnter: (entering) =>
        gsap.fromTo(
          entering,
          { opacity: 0, scale: 0.8 },
          { opacity: 1, scale: 1, duration: duration(0.4), ease: SPRING, clearProps: 'opacity,transform' },
        ),
    })
  }, [page, enterDelay])

  useDragToClose(scroller, onDragClose)

  // La carte qui s'efface et la pastille qui arrive suivent le défilement, au rythme du doigt.
  // (Les animations CSS liées au défilement ne marchaient pas dans l'app installée sur iPhone.)
  const followScroll = useRef<(() => void) | null>(null)
  useEffect(() => {
    const root = scroller.current
    const head = header.current
    const pill = root?.querySelector<HTMLElement>('.panel-pill')
    if (!root || !head || !pill || headerHeight === 0) return
    const away = head.animate([{}, { translate: '0 30%', scale: '0.9', opacity: 0 }], {
      duration: 1000,
      fill: 'both',
    })
    const arrive = pill.animate(
      [
        { translate: '0 -14px', scale: '0.9', opacity: 0 },
        { translate: '0 0', scale: '1', opacity: 1 },
      ],
      { duration: 1000, fill: 'both' },
    )
    away.pause()
    arrive.pause()
    const clamp = (value: number) => Math.min(1, Math.max(0, value))
    let frame = 0
    const update = () => {
      frame = 0
      const top = root.scrollTop
      away.currentTime = clamp(top / headerHeight) * 1000
      const shown = clamp((top - headerHeight * 0.55) / (headerHeight * 0.3))
      arrive.currentTime = shown * 1000
      // Invisible, la pastille laisse passer le doigt vers les photos en dessous.
      pill.classList.toggle('is-shown', shown > 0.5)
    }
    update()
    followScroll.current = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    return () => {
      cancelAnimationFrame(frame)
      followScroll.current = null
      away.cancel()
      arrive.cancel()
    }
  }, [headerHeight])

  const onScroll = () => {
    followScroll.current?.()
    const element = scroller.current
    if (!element || !page?.nextOffset) return
    if (element.scrollTop + element.clientHeight > element.scrollHeight - 1600)
      void load(page.nextOffset, false)
  }

  const photos = page?.photos ?? []
  const items = useMemo(
    () => gridItems(photos, columns, source.status === 'sorted' && source.group !== 'outing'),
    [photos, columns, source.status, source.group],
  )
  const tileFor = (id: string) =>
    scroller.current?.querySelector<HTMLElement>(`[data-photo-id="${CSS.escape(id)}"]`) ?? null
  /** Derrière la photo en grand, la grille suit : en fermant, la photo retrouve sa place. */
  const reveal = (id: string) => {
    const root = scroller.current
    const box = tileFor(id)?.getBoundingClientRect()
    const view = root?.getBoundingClientRect()
    if (box && view && box.top > view.top + 90 && box.bottom < view.bottom - 110) return
    const row = items.findIndex((item) => item.type === 'row' && item.photos.some((p) => p.photo.id === id))
    if (row >= 0) rows.current?.scrollToIndex(row, { align: 'center' })
  }
  const grid: ViewerGrid = { tileFor, reveal }

  const choose = (next: (previous: LibraryChip[]) => LibraryChip[]) => {
    const root = scroller.current
    if (root) beforeFilter.current = Flip.getState(root.querySelectorAll('.panel-tile'))
    setChips(next)
  }
  const toggle = (chip: LibraryChip) =>
    choose((previous) => (previous.includes(chip) ? previous.filter((c) => c !== chip) : [...previous, chip]))

  const counts = page?.counts
  const stats = counts
    ? [
        { value: counts.all, label: counts.all > 1 ? 'photos' : 'photo' },
        { value: counts.wow, label: 'Waouh' },
        { value: counts.expo, label: 'Expo' },
        { value: counts.sharp, label: counts.sharp > 1 ? 'nettes' : 'nette' },
      ]
    : []

  return (
    <div
      className="panel"
      ref={scroller}
      onScroll={onScroll}
      style={{ '--head-h': `${headerHeight}px` } as CSSProperties}
    >
      {/* Quand la carte s'en va en haut, une pastille à sa couleur la remplace (retour du 13/12). */}
      <div className="panel-pill-dock">
        <div
          className={`panel-pill is-${ink}`}
          style={color ? ({ '--card': color } as CSSProperties) : undefined}
        >
          <button type="button" className="panel-back" onClick={onBack} aria-label="Revenir" tabIndex={-1}>
            <ChevronLeftIcon size={20} />
          </button>
          <span className="panel-pill-title">{title}</span>
          {counts && <span className="panel-pill-count">{counts.all}</span>}
        </div>
      </div>
      <header
        ref={header}
        className={`panel-head ${color ? 'is-colored' : ''} is-${ink}`}
        style={color ? ({ '--card': color } as CSSProperties) : undefined}
        data-flip-id={flipId}
      >
        <div className="panel-top">
          <button type="button" className="panel-back" onClick={onBack} aria-label="Revenir">
            <ChevronLeftIcon size={24} />
          </button>
          <span className="panel-eyebrow">{eyebrow}</span>
          <span className="panel-spacer" />
        </div>
        <h1 className="panel-title">{title}</h1>
        {source.status === 'sorted' && (
          <dl className="panel-stats">
            {(stats.length > 0 ? stats : PLACEHOLDER_STATS).map((stat) => (
              <div key={stat.label}>
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {withChips && (
          <div className="panel-chips">
            <button
              type="button"
              className={chips.length === 0 ? 'is-on' : ''}
              aria-pressed={chips.length === 0}
              onClick={() => choose(() => [])}
            >
              Toutes
            </button>
            {CHIPS.map((chip) => (
              <button
                type="button"
                key={chip.id}
                className={chips.includes(chip.id) ? 'is-on' : ''}
                aria-pressed={chips.includes(chip.id)}
                onClick={() => toggle(chip.id)}
              >
                {chip.label}
                {counts && <span>{counts[chip.id]}</span>}
              </button>
            ))}
          </div>
        )}
        {hint && <p className="panel-hint">{hint}</p>}
      </header>

      {error && <p className="panel-empty">Impossible de charger les photos. Vérifie la connexion.</p>}
      {page && page.total === 0 && !error && (
        <p className="panel-empty">
          {chips.length > 0 ? 'Aucune photo avec ces filtres.' : 'Aucune photo ici pour l’instant.'}
        </p>
      )}

      <div className="panel-body">
        <Virtualizer ref={rows} scrollRef={scroller} startMargin={headerHeight} data={items}>
          {(item) =>
            item.type === 'header' ? (
              <h2 key={item.key} className="panel-section">
                {item.title}
                <span>{item.count}</span>
              </h2>
            ) : (
              <div key={item.key} className="panel-row" style={{ '--cols': columns } as CSSProperties}>
                {item.photos.map(({ photo, index }) => (
                  <button
                    type="button"
                    key={photo.id}
                    className="panel-tile"
                    data-photo-id={photo.id}
                    data-flip-id={`photo:${photo.id}`}
                    onClick={() => onOpenPhoto(photos, index, grid)}
                    aria-label="Voir la photo"
                  >
                    <img
                      src={photo.thumbUrl}
                      alt=""
                      decoding="async"
                      fetchPriority={index < 12 ? 'high' : 'auto'}
                      ref={markIfLoaded}
                      onLoad={(event) => event.currentTarget.classList.add('is-loaded')}
                    />
                    {photo.love === 4 && (
                      <span className="panel-wow" aria-hidden="true">
                        <StarIcon size={14} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )
          }
        </Virtualizer>
      </div>
      <div className="panel-foot" />
    </div>
  )
}

const NO_CHIPS: LibraryChip[] = []

/** Les chiffres de l'en-tête, avant que la liste n'arrive : la place est déjà prise. */
const PLACEHOLDER_STATS = [
  { value: '–', label: 'photos' },
  { value: '–', label: 'Waouh' },
  { value: '–', label: 'Expo' },
  { value: '–', label: 'nettes' },
]

/** Une miniature déjà dans le cache du téléphone s'affiche sans fondu. */
function markIfLoaded(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth > 0) image.classList.add('is-loaded')
}

/**
 * Tirer vers le bas (en haut de la liste) ou glisser depuis le bord gauche : le dossier suit
 * le doigt en rétrécissant ; lâché assez loin, il se referme, sinon il reprend sa place.
 */
function useDragToClose(ref: React.RefObject<HTMLDivElement | null>, onClose?: () => void) {
  const close = useRef(onClose)
  close.current = onClose
  const enabled = Boolean(onClose)

  useEffect(() => {
    const element = ref.current
    if (!element || !enabled) return
    let start: { x: number; y: number; edge: boolean } | null = null
    let mode: 'down' | 'side' | null = null
    let distance = 0

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!touch || event.touches.length > 1) return
      start = { x: touch.clientX, y: touch.clientY, edge: touch.clientX < 28 }
      mode = null
      distance = 0
    }
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!start || !touch) return
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      if (!mode) {
        if (start.edge && dx > 10 && dx > Math.abs(dy)) mode = 'side'
        else if (element.scrollTop <= 0 && dy > 10 && dy > Math.abs(dx)) mode = 'down'
        else if (Math.abs(dx) > 10 || Math.abs(dy) > 10) start = null
        if (!mode) return
      }
      event.preventDefault()
      distance = Math.max(0, mode === 'side' ? dx : dy)
      const progress = Math.min(1, distance / 420)
      gsap.set(element, {
        x: mode === 'side' ? distance * 0.55 : 0,
        y: mode === 'down' ? distance * 0.55 : 0,
        scale: 1 - progress * 0.22,
        borderRadius: 44 * Math.min(1, progress * 3),
        transformOrigin: '50% 20%',
      })
    }
    const onEnd = () => {
      if (!start || !mode) {
        start = null
        return
      }
      start = null
      mode = null
      if (distance > 110) close.current?.()
      else
        gsap.to(element, {
          x: 0,
          y: 0,
          scale: 1,
          borderRadius: 0,
          duration: duration(0.45),
          ease: SPRING,
          clearProps: 'transform,borderRadius',
        })
    }

    element.addEventListener('touchstart', onStart, { passive: true })
    element.addEventListener('touchmove', onMove, { passive: false })
    element.addEventListener('touchend', onEnd)
    element.addEventListener('touchcancel', onEnd)
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', onEnd)
    }
  }, [ref, enabled])
}

/** 3 colonnes sur le téléphone, plus sur un grand écran. */
const pickColumns = () => (window.innerWidth >= 1100 ? 6 : window.innerWidth >= 700 ? 5 : 3)

function useColumns(): number {
  const [columns, setColumns] = useState(pickColumns)
  useEffect(() => {
    const onResize = () => setColumns(pickColumns())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return columns
}
