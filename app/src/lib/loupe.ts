/**
 * Position de la photo agrandie pour un doigt en (x, y) : le doigt à gauche de l'écran
 * montre la gauche de la photo, à droite la droite, et de même en hauteur. On explore
 * toute la photo sans que le doigt cache ce qu'on regarde.
 */
export function loupeOffset(
  finger: { x: number; y: number },
  view: { width: number; height: number },
  image: { width: number; height: number },
) {
  const fx = Math.min(1, Math.max(0, finger.x / view.width))
  const fy = Math.min(1, Math.max(0, finger.y / view.height))
  return {
    x: -(image.width - view.width) * fx,
    y: image.height > view.height ? -(image.height - view.height) * fy : (view.height - image.height) / 2,
  }
}
