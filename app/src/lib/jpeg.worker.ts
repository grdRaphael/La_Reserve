/// <reference lib="webworker" />
/**
 * Convertit une photo en JPEG dans un fil à part (retour du 15/12) : faite sur la page, la
 * conversion figeait l'écran un instant, en plein glissement d'une photo à l'autre.
 */
export type JpegRequest = { id: number; url: string; quality: number }
export type JpegResult = { id: number; blob: Blob | null }

self.onmessage = async (event: MessageEvent<JpegRequest>) => {
  const { id, url, quality } = event.data
  let blob: Blob | null = null
  try {
    const response = await fetch(url)
    if (response.ok) {
      const image = await createImageBitmap(await response.blob())
      const canvas = new OffscreenCanvas(image.width, image.height)
      const context = canvas.getContext('2d')
      context?.drawImage(image, 0, 0)
      image.close()
      if (context) blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    }
  } catch {
    // La page essaiera elle-même.
  }
  self.postMessage({ id, blob } satisfies JpegResult)
}
