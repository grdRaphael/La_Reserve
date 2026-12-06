import type { CSSProperties } from 'react'
import type { TagDto } from '../../../shared/api'
import { Emoji } from '../../ui/Emoji'

/**
 * Étiquettes perso posées sur la photo (retour du 04/12) : de petites pastilles en bas de
 * la photo, au lieu de la rangée du haut. Elles se posent depuis la roue (« Étiquettes ») ;
 * toucher une pastille la retire.
 */
export function PhotoTags({ tags, onRemove }: { tags: TagDto[]; onRemove: (tag: TagDto) => void }) {
  return (
    <div className="photo-tags">
      {tags.map((tag) => (
        <button
          key={tag.id}
          type="button"
          className="photo-tag"
          style={{ '--tag-color': tag.color ?? '#8D99AE' } as CSSProperties}
          // Toucher la pastille ne doit pas ouvrir la roue ni faire glisser la photo.
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onRemove(tag)}
          aria-label={`Retirer l'étiquette ${tag.label}`}
        >
          {tag.emoji && <Emoji char={tag.emoji} />}
          {tag.label}
          <span aria-hidden="true">✕</span>
        </button>
      ))}
    </div>
  )
}
