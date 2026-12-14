/**
 * Les écrans posés par-dessus un autre (la feuille de rafale, la photo agrandie) ont leur
 * propre étape dans l'historique (retours du 14/12). Le geste « retour » de l'iPhone (glisser
 * depuis le bord gauche) ne quitte alors plus le tri pour l'accueil :
 * - avec `onBack`, il ferme l'écran posé par-dessus (la photo agrandie) ;
 * - sans, il ne fait rien (la feuille de rafale : le geste gênait la coupure du comparateur,
 *   on en sort par le bouton en haut à gauche).
 *
 * L'écran d'en dessous ne voit rien : `isOverlayPop()` dit à la navigation de l'app que ce
 * retour-là ne concernait qu'un écran posé par-dessus.
 */
type Overlay = { onBack?: () => void }

const stack: Overlay[] = []
/** Retours demandés par nous-mêmes en fermant des écrans : la navigation les ignore. */
let skip = 0
/** Étapes à retirer de l'historique, regroupées en un seul retour (plusieurs écrans d'un coup). */
let pending = 0
let overlayPop = false

const depthOf = (state: unknown) => (state as { reserveOverlay?: number } | null)?.reserveOverlay ?? 0

const push = (depth: number) =>
  window.history.pushState({ ...window.history.state, reserveOverlay: depth }, '', window.location.href)

if (typeof window !== 'undefined') {
  // Page rechargée pendant qu'un écran était ouvert par-dessus : il n'existe plus.
  if (depthOf(window.history.state) > 0) {
    window.history.replaceState({ ...window.history.state, reserveOverlay: 0 }, '', window.location.href)
  }
  // Écouté dès le chargement, donc avant la navigation de l'app.
  window.addEventListener('popstate', (event) => {
    overlayPop = false
    if (skip > 0) {
      skip -= 1
      overlayPop = true
      return
    }
    const depth = depthOf(event.state)
    while (stack.length > depth) {
      overlayPop = true
      const top = stack[stack.length - 1] as Overlay
      if (!top.onBack) {
        // Cet écran ne se ferme pas par le geste : on remet les étapes retirées.
        for (let level = depth + 1; level <= stack.length; level += 1) push(level)
        return
      }
      stack.pop()
      top.onBack()
    }
  })
}

/** Vrai pendant un retour qui n'a concerné qu'un écran posé par-dessus. */
export function isOverlayPop(): boolean {
  return overlayPop
}

/**
 * Ouvre une étape d'historique pour un écran posé par-dessus. Sans `onBack`, le geste
 * « retour » ne fait rien. La fonction rendue referme l'étape quand l'écran se ferme
 * autrement (bouton Fermer, Trier…) : à rendre par le `useEffect` qui l'ouvre.
 */
export function openOverlay(onBack?: () => void): () => void {
  const entry: Overlay = { onBack }
  stack.push(entry)
  push(stack.length)
  return () => {
    const index = stack.indexOf(entry)
    if (index < 0) return
    pending += stack.length - index
    stack.length = index
    // Plusieurs écrans fermés d'un coup (la loupe et la feuille) : un seul retour.
    queueMicrotask(() => {
      if (pending === 0) return
      skip += 1
      window.history.go(-pending)
      pending = 0
    })
  }
}
