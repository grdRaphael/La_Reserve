import { shortLabel } from '../../lib/wheel'
import { Emoji } from '../../ui/Emoji'

/** Le dessin d'une carte à collectionner : le nom gravé, l'image éclairée, ses photos en bas. */
export function CardFace({
  label,
  emoji,
  count,
}: {
  label: string
  emoji: string | null
  /** Les photos déjà triées de ce sujet (null : pas encore su). */
  count: number | null
}) {
  return (
    <>
      <span className="hand-frame" aria-hidden="true" />
      <span className="hand-label">{shortLabel(label)}</span>
      <span className="hand-emoji" aria-hidden="true">
        <Emoji char={emoji ?? '🏷️'} />
      </span>
      <span className="hand-count" aria-hidden="true">
        <ApertureIcon />
        {count}
      </span>
    </>
  )
}

/** Le diaphragme d'un objectif photo, devant le nombre de photos : plein et simple, il se gaufre bien. */
function ApertureIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.27 10.8 22.35 14.31A10.6 10.6 0 0 1 16.27 21.7ZM15.17 15.1V22.11A10.6 10.6 0 0 1 5.74 20.55ZM10.9 16.3 4.83 19.81A10.6 10.6 0 0 1 1.46 10.85ZM7.73 13.2 1.65 9.69A10.6 10.6 0 0 1 7.73 2.3ZM8.83 8.9V1.89A10.6 10.6 0 0 1 18.26 3.45ZM13.1 7.7 19.17 4.19A10.6 10.6 0 0 1 22.54 13.15Z" />
    </svg>
  )
}
