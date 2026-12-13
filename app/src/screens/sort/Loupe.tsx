import type { PhotoCard } from '../../../shared/api'
import { loupeOffset } from '../../lib/loupe'
import { useTopColor } from '../../lib/usePageColor'
import { Emoji } from '../../ui/Emoji'

/** Grossissement de la loupe. */
const ZOOM = 2.5

/**
 * La loupe (retour du 04/12) : appui long sur la photo, elle s'affiche en grand (×2,5)
 * tant que le doigt reste posé ; on déplace le doigt pour l'explorer (netteté, détails).
 * Le doigt levé, on revient au tri.
 */
export function Loupe({ photo, finger }: { photo: PhotoCard; finger: { x: number; y: number } }) {
  useTopColor('#000')
  const view = { width: window.innerWidth, height: window.innerHeight }
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
  const width = view.width * ZOOM
  const image = { width, height: width / ratio }
  const offset = loupeOffset(finger, view, image)
  return (
    <div className="loupe" aria-hidden="true">
      <img
        className="loupe-photo"
        src={photo.displayUrl}
        alt=""
        draggable={false}
        style={{
          width: image.width,
          height: image.height,
          transform: `translate(${offset.x}px, ${offset.y}px)`,
        }}
      />
      <p className="loupe-hint">
        <Emoji char="🔍" /> Déplace le doigt pour explorer · lâche pour revenir
      </p>
    </div>
  )
}
