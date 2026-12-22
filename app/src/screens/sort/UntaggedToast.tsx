import { useEffect, useRef } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { Emoji } from '../../ui/Emoji'

/** Le temps de lire et de toucher « Taguer ». */
const TOAST_MS = 5000

/**
 * Photo gardée sans tag (demande du 22/12) : on ne bloque plus le tri. La photo est rangée dans
 * « Sans tag », et ce petit mot permet de la rappeler. https://alistapart.com/article/neveruseawarning/
 */
export function UntaggedToast({
  photo,
  onTag,
  onClose,
}: {
  photo: PhotoCard
  onTag: () => void
  onClose: () => void
}) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const timer = window.setTimeout(() => closeRef.current(), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="untagged-toast" role="status" onPointerDown={(event) => event.stopPropagation()}>
      <span className="untagged-photo" aria-hidden="true">
        <img src={photo.thumbUrl} alt="" />
        <Emoji char="🏷️" />
      </span>
      <span>Gardée sans tag</span>
      <button type="button" onClick={onTag}>
        Taguer
      </button>
    </div>
  )
}
