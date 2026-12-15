/** « retry » : l'iPhone n'ouvre le partage que juste après un tap, il faut toucher encore. */
export type ShareResult = 'shared' | 'cancelled' | 'downloaded' | 'retry'

/** Ce qu'on utilise de `navigator` (l'ordinateur n'a pas toujours le partage de fichiers). */
export type ShareTarget = {
  share?: (data: { files: File[] }) => Promise<void>
  canShare?: (data: { files: File[] }) => boolean
}

/** Ouvre la feuille de partage ; là où elle n'existe pas (ordinateur), télécharge la photo. */
export async function deliver(
  file: File,
  target: ShareTarget,
  save: (file: File, name: string) => void,
): Promise<ShareResult> {
  const data = { files: [file] }
  if (!target.share || !target.canShare?.(data)) {
    save(file, file.name)
    return 'downloaded'
  }
  try {
    await target.share(data)
    return 'shared'
  } catch (err) {
    const name = err instanceof Error ? err.name : ''
    if (name === 'AbortError') return 'cancelled'
    if (name === 'NotAllowedError') return 'retry'
    throw err
  }
}
