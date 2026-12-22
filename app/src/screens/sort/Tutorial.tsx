import { useEffect, useRef } from 'react'
import { useTopShade } from '../../lib/usePageColor'
import { Emoji } from '../../ui/Emoji'

const TUTORIAL_KEY = 'reserve:tutorial-done'
/** Celui de l'écran « Ma roue », à sa première ouverture (retour du 07/12). */
export const WHEEL_TUTORIAL_KEY = 'reserve:wheel-tutorial-done'

/** Le tutoriel a-t-il déjà été vu sur ce téléphone ? */
export function tutorialDone(key: string = TUTORIAL_KEY): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return true
  }
}

/** « Revoir le tutoriel » (page Réglages) : il revient à la prochaine ouverture du tri (et de « Ma roue »). */
export function resetTutorial() {
  try {
    localStorage.removeItem(TUTORIAL_KEY)
    localStorage.removeItem(WHEEL_TUTORIAL_KEY)
  } catch {
    // Stockage indisponible : rien à effacer.
  }
}

export function markTutorialDone(key: string = TUTORIAL_KEY) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Stockage indisponible (navigation privée) : rien de grave, il reviendra.
  }
}

/**
 * Le tutoriel de la première ouverture (retour du 07/12), comme celui de Tinder : un seul
 * écran, court, qui montre les gestes avec un doigt animé au-dessus de la photo, puis
 * disparaît pour de bon. Il remplace la ligne d'aide qui restait sous la photo.
 * Un seul écran plutôt qu'une suite de bulles : https://www.nngroup.com/articles/mobile-instructional-overlay/
 */
export function Tutorial({ loveUp, onClose }: { loveUp: boolean; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => button.current?.focus(), [])
  // Le voile de .tutorial : rgb(14 8 36 / 0.82).
  useTopShade('rgb(14 8 36)', 82)

  const close = () => {
    markTutorialDone()
    onClose()
  }

  return (
    <div
      className="tutorial"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={close}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close()
      }}
    >
      <h2 id="tutorial-title" className="tutorial-title">
        Trier, c'est un jeu de glisse
      </h2>
      <div className="tutorial-stage" aria-hidden="true">
        <span className="tutorial-dir up">
          {loveUp ? (
            <>
              <Emoji char="😍" /> Waouh
            </>
          ) : (
            <>
              <Emoji char="🖼️" /> Expo / Insta
            </>
          )}
        </span>
        <span className="tutorial-dir left">
          <Emoji char="🗑️" /> Écarter
        </span>
        <div className="tutorial-photo">
          <span className="tutorial-finger">
            <Emoji char="👆" />
          </span>
        </div>
        <span className="tutorial-dir right">
          <Emoji char="👍" /> Garder
        </span>
        <span className="tutorial-dir down">
          <Emoji char="⏳" /> Plus tard
        </span>
      </div>
      <ul className="tutorial-tips">
        <li>
          <Emoji char="😍" />{' '}
          {loveUp
            ? 'Un coup de cœur ? Glisse vers le haut, puis choisis Insta, Expo ou les deux.'
            : 'Un coup de cœur ? Glisse à droite et maintiens : le cœur se remplit.'}
        </li>
        <li>
          <Emoji char="🃏" /> Touche une carte : son tag se colle sur la photo.
        </li>
        <li>
          <Emoji char="✨" /> La carte qui brille, au milieu, c'est la suggestion de l'IA.
        </li>
        <li>
          <Emoji char="🎡" /> Touche la photo pour ouvrir la roue des tags.
        </li>
      </ul>
      <p className="sr-only">
        {loveUp
          ? "Glisse la photo à droite pour la garder, à gauche pour l'écarter, vers le haut pour la mettre dans Waouh, vers le bas pour plus tard."
          : "Glisse la photo à droite pour la garder, à gauche pour l'écarter, vers le haut pour Expo ou Insta, vers le bas pour plus tard. À droite, maintiens la photo pour la mettre dans Waouh."}
      </p>
      <button ref={button} type="button" className="tutorial-go" onClick={close}>
        C'est parti !
      </button>
    </div>
  )
}
