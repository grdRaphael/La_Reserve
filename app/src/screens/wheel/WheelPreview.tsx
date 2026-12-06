import { useLayoutEffect, useRef, useState } from 'react'
import {
  FAN_ITEM,
  fanItems,
  fanLayout,
  fitAnchor,
  opensSubWheel,
  type WheelItem,
  type WheelSource,
} from '../../lib/wheel'
import { Fan } from '../sort/Fan'

/** Marge pour une case et son nom courbé (comme fitAnchor). */
const MARGIN = FAN_ITEM / 2 + 22

/**
 * Aperçu de la roue (écran « Ma roue ») : le vrai éventail, tel qu'il s'ouvre sous le pouce
 * droit. Toucher un dossier y entre, comme pendant le tri ; « Retour » remonte.
 */
export function WheelPreview({
  source,
  path,
  onOpen,
  onBack,
}: {
  source: WheelSource
  path: string[]
  onOpen: (item: WheelItem) => void
  onBack: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  const [page, setPage] = useState(0)

  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [])

  const pathKey = path.join('/')
  // Nouveau dossier : on repart de sa première page.
  const [shownPath, setShownPath] = useState(pathKey)
  if (shownPath !== pathKey) {
    setShownPath(pathKey)
    setPage(0)
  }

  const items = fanItems(source, path, page)
  const positions = fanLayout(items.length, 'left')
  // Assez haut pour l'éventail entier, quel que soit le nombre de cases.
  const ys = positions.map((point) => point.y)
  const height = Math.max(260, Math.ceil(Math.max(...ys) - Math.min(...ys) + 2 * MARGIN + 8))
  const anchor = fitAnchor({ x: width - 56, y: height - 44 }, positions, { width, height })

  return (
    <div ref={box} className="wheel-preview" style={{ height }}>
      <span className="wheel-preview-thumb" style={{ left: anchor.x, top: anchor.y }} aria-hidden="true" />
      <Fan
        items={items}
        positions={positions}
        anchor={anchor}
        active={null}
        level={`${pathKey}#${page}`}
        interactive
        onPick={(index) => {
          const item = items[index]
          if (!item) return
          if (item.kind === 'back') onBack()
          else if (item.kind === 'more') setPage(item.page)
          else if (opensSubWheel(item) || item.kind === 'tags') onOpen(item)
        }}
        onClose={() => {}}
      />
    </div>
  )
}
