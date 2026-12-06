import { CUSTOM_LABEL, type WheelConfig } from '../../../shared/wheelConfig'
import { saveWheelConfig } from '../../lib/useWheelConfig'
import { type WheelItem, wheelEmoji, wheelLabel, wheelTrail } from '../../lib/wheel'
import { addNode, childrenAt, moveTo, nodeKey, placementOf, removeAt } from '../../lib/wheelEdit'
import { Emoji } from '../../ui/Emoji'
import { BottomSheet } from '../wheel/BottomSheet'

/** La case de la roue (dans les réglages) qui correspond à ce qu'on voit dans l'éventail. */
export function caseKey(item: WheelItem): string | null {
  if (item.kind === 'subject') return `subject:${item.subject.id}`
  if (item.kind === 'quick') return `tag:${item.tag.id}`
  if (item.kind === 'category' || item.kind === 'group') return `folder:${item.id}`
  if (item.kind === 'tags' || item.kind === 'search') return item.kind
  return null
}

/** La case telle qu'on l'ajoute à la roue (une catégorie perso du dossier « Mes catégories », par exemple). */
function nodeOf(item: WheelItem) {
  if (item.kind === 'subject') return { type: 'subject', id: item.subject.id } as const
  if (item.kind === 'quick') return { type: 'tag', id: item.tag.id } as const
  return null
}

/**
 * Appui long sur une case pendant le tri (retour du 06/12, idée du QuickMenu de Procreate) :
 * la mettre dans la roue de départ, la retirer, ou ouvrir « Ma roue ». Une étiquette qu'on
 * utilise souvent remonte ainsi en un geste, sans quitter la photo.
 */
export function CaseMenu({
  item,
  config,
  onClose,
  onOpenWheel,
}: {
  item: WheelItem
  config: WheelConfig
  onClose: () => void
  onOpenWheel: () => void
}) {
  const key = caseKey(item)
  const placed = key ? placementOf(config, key) : null
  const index = placed ? (childrenAt(config, placed)?.findIndex((node) => nodeKey(node) === key) ?? -1) : -1
  const node = nodeOf(item)
  const atRoot = placed?.length === 0
  const where = placed
    ? atRoot
      ? 'Dans la roue de départ'
      : `Dans « ${wheelTrail(config, placed).join(' › ')} »`
    : item.kind === 'quick'
      ? `Dans le dossier « ${CUSTOM_LABEL} »`
      : 'Rangée automatiquement'

  const run = (next: WheelConfig) => {
    saveWheelConfig(next)
    onClose()
  }

  return (
    <BottomSheet title={`${wheelEmoji(item)} ${wheelLabel(item)}`} onClose={onClose}>
      <p className="wheel-hint">{where}</p>
      <div className="wheel-other">
        {!atRoot && (placed || node) && (
          <button
            type="button"
            className="sort-link"
            onClick={() => {
              if (placed && index >= 0) run(moveTo(config, placed, index, []))
              else if (node) run(addNode(config, [], node))
            }}
          >
            <Emoji char="⭐" /> Mettre dans la roue de départ
          </button>
        )}
        {placed && index >= 0 && (
          <button
            type="button"
            className="sort-link danger"
            onClick={() => run(removeAt(config, placed, index))}
          >
            <Emoji char="🗑" /> Retirer de la roue
          </button>
        )}
        <button type="button" className="sort-link" onClick={onOpenWheel}>
          <Emoji char="🎡" /> Régler ma roue…
        </button>
      </div>
    </BottomSheet>
  )
}
