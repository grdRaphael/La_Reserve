import { type CSSProperties, useEffect, useRef } from 'react'
import { useBallStyle } from '../../lib/useBallStyle'
import { Emoji } from '../../ui/Emoji'
import { markTutorialDone, WHEEL_TUTORIAL_KEY } from '../sort/Tutorial'

const DEMO = [
  { emoji: '🦁', color: '#E0A63A' },
  { emoji: '🦓', color: '#8D99AE' },
  { emoji: '🦩', color: '#F28CB1' },
]

/**
 * Le mode d'emploi de « Ma roue », à sa première ouverture (retour du 07/12) : il remplace la
 * ligne d'aide qui restait sous la roue. Un seul écran, comme le tutoriel du tri.
 */
export function WheelTutorial({ onClose }: { onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const ball = useBallStyle()
  useEffect(() => button.current?.focus({ preventScroll: true }), [])

  const close = () => {
    markTutorialDone(WHEEL_TUTORIAL_KEY)
    onClose()
  }

  return (
    <div
      className="tutorial"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wheel-tutorial-title"
      onClick={close}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close()
      }}
    >
      <h2 id="wheel-tutorial-title" className="tutorial-title">
        Compose ta roue
      </h2>
      <div className="wheel-demo" aria-hidden="true">
        {DEMO.map((item) => (
          <span
            key={item.emoji}
            className={`wheel-demo-ball ball ball-${ball}`}
            style={{ '--item-color': item.color } as CSSProperties}
          >
            <Emoji char={item.emoji} className="fan-emoji" />
          </span>
        ))}
        <span className="wheel-demo-finger">
          <Emoji char="👆" />
        </span>
      </div>
      <ul className="tutorial-tips">
        <li>
          <Emoji char="👆" /> Glisse une bulle pour changer sa place.
        </li>
        <li>
          <Emoji char="📂" /> Touche un dossier pour l'ouvrir.
        </li>
        <li>
          <Emoji char="⏳" /> Appuie longtemps sur une bulle pour la modifier ou la ranger ailleurs.
        </li>
        <li>
          <Emoji char="✨" /> En bas, touche + pour ajouter. Maintiens la ligne puis glisse-la pour choisir la
          place.
        </li>
        <li>
          <Emoji char="🗑️" /> Touche − pour enlever, ou glisse la bulle vers le bas.
        </li>
      </ul>
      <button ref={button} type="button" className="tutorial-go" onClick={close}>
        C'est parti !
      </button>
    </div>
  )
}
