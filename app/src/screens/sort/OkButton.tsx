import { hapticTrigger } from 'ios-haptics'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { OkShape } from '../../lib/editLayout'
import { pop } from '../../lib/fireworks'

/** Le temps de voir le bouton rebondir avant de refermer. */
const DONE_MS = 240
/** Coupée par le bord, la bulle continue un peu hors de l'écran : enfoncée, elle ne s'en décolle pas. */
const BLEED = 16

/**
 * L'énorme bulle OK (retour du 07/12 : « un gros bouton qu'on a envie d'appuyer dessus »). Elle
 * épouse la roue. Une face brillante posée sur sa tranche, qui s'enfonce d'un coup et remonte
 * en ressort : https://www.joshwcomeau.com/animation/3d-button/
 */
export function OkButton({
  shape,
  cut,
  ready,
  onPress,
}: {
  shape: OkShape
  /** Le bord de l'écran qui la coupe. */
  cut: 'left' | 'right' | null
  ready: () => boolean
  onPress: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const [down, setDown] = useState(false)
  const [done, setDone] = useState(false)
  const close = useRef(onPress)
  close.current = onPress

  // La vibration de l'iPhone, sur un vrai toucher.
  useEffect(() => {
    hapticTrigger(button.current ?? undefined)
  }, [])
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => close.current(), DONE_MS)
    return () => clearTimeout(timer)
  }, [done])

  const bleed = cut ? BLEED : 0
  const start = cut === 'left' ? bleed : 0
  const style = {
    left: shape.left - start,
    top: shape.top,
    width: shape.width + bleed,
    height: shape.height,
    '--cx': `${shape.cx + start}px`,
    '--cy': `${shape.cy}px`,
    '--r': `${shape.r}px`,
    '--text': `${Math.round(Math.min(shape.width * 0.4, 46))}px`,
    '--pad-left': `${start}px`,
    '--pad-right': `${cut === 'right' ? bleed : 0}px`,
  } as CSSProperties
  const release = () => setDown(false)

  return (
    <div
      className={['ok-bubble', cut && `cut-${cut}`, down && 'is-down', done && 'is-done']
        .filter(Boolean)
        .join(' ')}
      style={style}
    >
      <span className="ok-glow" aria-hidden="true" />
      <span className="ok-lip" aria-hidden="true" />
      <button
        ref={button}
        type="button"
        className="ok-face"
        aria-label="Terminer"
        onPointerDown={() => setDown(true)}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onClick={() => {
          if (done || !ready()) return
          if ('vibrate' in navigator) navigator.vibrate(18)
          pop(
            { x: shape.left + shape.width / 2, y: shape.top + shape.height / 2 },
            ['#8DF7B6', '#35B56A', '#FFFFFF'],
            55,
          )
          setDone(true)
        }}
      >
        <span className="ok-shine" aria-hidden="true" />
        <span className="ok-text">OK</span>
      </button>
    </div>
  )
}
