import type { Preload } from './photoQueue'

/** Préchargement dans le navigateur : télécharge puis décode l'image hors écran. */
export const browserPreload: Preload = async (url) => {
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  await image.decode()
}
