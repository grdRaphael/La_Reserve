import { useReducer } from 'react'

import { fluentCandidates } from '../lib/fluentEmoji'

/** Les fichiers introuvables : on ne les redemande pas. */
const missing = new Set<string>()

/**
 * Remplace le texte d'un élément (hors React, ex. dans ray-menu) par l'icône 3D ; si aucun
 * fichier n'existe, le texte reste.
 */
export function fluentizeElement(element: HTMLElement) {
  const text = element.textContent ?? ''
  if (!text.trim() || element.dataset.fluent) return
  const urls = fluentCandidates(text).filter((url) => !missing.has(url))
  if (urls.length === 0) return
  element.dataset.fluent = text
  const image = document.createElement('img')
  image.className = 'emoji-3d'
  image.alt = text
  image.draggable = false
  let attempt = 0
  image.onerror = () => {
    missing.add(urls[attempt] ?? '')
    attempt += 1
    const next = urls[attempt]
    if (next) image.src = next
    else element.textContent = text
  }
  image.src = urls[0] ?? ''
  element.replaceChildren(image)
}

/** Un emoji en 3D ; s'il n'existe pas en Fluent, l'emoji du téléphone. */
export function Emoji({ char, className }: { char: string | null | undefined; className?: string }) {
  const [, retry] = useReducer((count: number) => count + 1, 0)
  const text = char ?? ''
  const url = fluentCandidates(text).find((candidate) => !missing.has(candidate))
  if (!url) return <span className={className}>{text}</span>
  return (
    <img
      src={url}
      alt={text}
      className={className ? `emoji-3d ${className}` : 'emoji-3d'}
      draggable={false}
      decoding="async"
      onError={() => {
        missing.add(url)
        retry()
      }}
    />
  )
}
