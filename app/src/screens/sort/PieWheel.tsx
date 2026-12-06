import type { CSSProperties } from 'react'
import {
  opensSubWheel,
  shortLabel,
  type WheelItem,
  wheelColor,
  wheelEmoji,
  wheelLabel,
} from '../../lib/wheel'
import { itemKey } from '../../lib/wheelStyles'
import { Emoji } from '../../ui/Emoji'
import * as Pie from '../../vendor/pie-menu/primitive'

/**
 * La roue de la bibliothèque Pie Menu (style « Pie Menu », retour du 06/12), dans sa
 * version sans style, habillée aux couleurs de la Réserve. Elle ne connaît qu'un niveau :
 * toucher un dossier garde la roue ouverte et remplace ses cases par celles du dossier.
 */
export function PieWheel({
  items,
  path,
  client,
  caption,
  onPick,
  onClose,
}: {
  items: WheelItem[]
  path: string[]
  client: { x: number; y: number }
  caption: string
  onPick: (index: number) => void
  onClose: () => void
}) {
  // « Fermer » est inutile ici : toucher le centre ferme la roue.
  const shown = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind !== 'close')
  return (
    <Pie.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Pie.Trigger
        className="pie-anchor"
        style={{ left: client.x, top: client.y }}
        tabIndex={-1}
        aria-label="Roue"
      />
      <Pie.Content className="pie-wheel" radius={112} deadZone={34} aria-label={caption}>
        <Pie.Indicator className="pie-wedge" />
        <Pie.Center className="pie-center">
          <span>{path.length > 0 ? caption : '✕'}</span>
        </Pie.Center>
        {shown.map(({ item, index }) => (
          <Pie.Item
            key={itemKey(path, item)}
            className="pie-item"
            textValue={wheelLabel(item)}
            style={{ '--item-color': wheelColor(item) } as CSSProperties}
            onSelect={(event) => {
              // Un dossier, « Plus… » ou « Retour » : la roue reste ouverte, avec les nouvelles cases.
              if (opensSubWheel(item) || item.kind === 'back') event.preventDefault()
              onPick(index)
            }}
          >
            <span className="pie-bubble">
              <Emoji char={wheelEmoji(item)} />
            </span>
            <span className="pie-label">{shortLabel(wheelLabel(item))}</span>
          </Pie.Item>
        ))}
      </Pie.Content>
    </Pie.Root>
  )
}
