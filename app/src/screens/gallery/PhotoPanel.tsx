import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Virtualizer } from 'virtua'
import type { LibraryChip, LibraryGroup, LibraryPhoto, LibraryPhotosResponse } from '../../../shared/api'
import { apiGet } from '../../lib/api'
import { CHIPS, gridItems, photosUrl } from '../../lib/library'
import { ChevronLeftIcon } from '../settings/SettingsIcons'
import { StarIcon } from '../sort/Icons'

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
  /** Un geste a changé des photos (écartée, retriée) : on recharge. */
  version: number
  hint?: ReactNode
  onBack: () => void
  onOpenPhoto: (photos: LibraryPhoto[], index: number, thumbFor: (id: string) => HTMLElement | null) => void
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
  version,
  hint,
  onBack,
  onOpenPhoto,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const [headerHeight, setHeaderHeight] = useState(0)
  const [chips, setChips] = useState<LibraryChip[]>([])
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState(false)
  const loading = useRef(false)
  const columns = useColumns()

  const load = useCallback(
    async (offset: number, reset: boolean) => {
      if (loading.current && !reset) return
      loading.current = true
      try {
        const next = await apiGet<LibraryPhotosResponse>(photosUrl({ ...source, chips, offset }))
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
    [source, chips],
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

  const onScroll = () => {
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
  const thumbFor = (id: string) =>
    scroller.current?.querySelector<HTMLElement>(`[data-photo-id="${CSS.escape(id)}"] img`) ?? null

  const toggle = (chip: LibraryChip) =>
    setChips((previous) =>
      previous.includes(chip) ? previous.filter((c) => c !== chip) : [...previous, chip],
    )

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
    <div className="panel" ref={scroller} onScroll={onScroll}>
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
        {source.status === 'sorted' && stats.length > 0 && (
          <dl className="panel-stats">
            {stats.map((stat) => (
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
              onClick={() => setChips([])}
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
        <Virtualizer scrollRef={scroller} startMargin={headerHeight} data={items}>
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
                    onClick={() => onOpenPhoto(photos, index, thumbFor)}
                    aria-label="Voir la photo"
                  >
                    <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" />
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
