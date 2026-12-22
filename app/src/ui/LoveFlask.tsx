import { memo, type Ref, useEffect, useId, useImperativeHandle, useRef } from 'react'
import { DRAIN_MS } from '../lib/loveHold'
import SloshGauge, { type SloshHandle } from '../vendor/react-bits/SloshGauge'

/** Le cœur, dessiné sur 48 × 44. */
const HEART =
  'M24 42C9 31 2 23 2 13.5 2 6.5 7.5 2 13.5 2 18 2 21.5 4.5 24 8.5 26.5 4.5 30 2 34.5 2 40.5 2 46 6.5 46 13.5 46 23 39 31 24 42Z'
const SCALE = 2.2
const WIDTH = Math.round(48 * SCALE)
const HEIGHT = Math.round(44 * SCALE)
/** Le même, à sa taille à l'écran : la forme du flacon de liquide. */
const SHAPE = `path("${HEART.replace(/[\d.]+/g, (value) => (Number(value) * SCALE).toFixed(1))}")`

/** Le liquide a de l'élan, donc un léger retard : on vise un peu plus haut pour finir plein à l'heure. */
const LEAD_MS = 70

export type FlaskHandle = {
  /** La photo bouge (px, positif vers la droite) : le liquide penche de l'autre côté. */
  push: (dx: number) => void
}

/**
 * Le cœur en verre de « Waouh » (retours des 18 et 22/12). Il se remplit pendant qu'on tient la
 * photo dans la zone, aux mêmes vitesses que `LoveHold`, et se vide si on en sort. Le liquide est
 * la « Slosh Gauge » de React Bits : il ballotte quand il monte et quand la photo bouge.
 */
export const LoveFlask = memo(function LoveFlask({
  filling,
  holdMs,
  handle,
}: {
  filling: boolean
  /** Le temps de le remplir en entier. */
  holdMs: number
  handle?: Ref<FlaskHandle>
}) {
  const liquid = useRef<SloshHandle>(null)
  const level = useRef(0)

  useImperativeHandle(handle, () => ({
    push: (dx) => liquid.current?.nudge(Math.max(-9, Math.min(9, dx * 0.4))),
  }))

  useEffect(() => {
    let frame = 0
    let last = performance.now()
    const step = (now: number) => {
      const elapsed = Math.max(0, now - last)
      last = now
      level.current += filling ? elapsed / holdMs : -elapsed / DRAIN_MS
      level.current = Math.min(1, Math.max(0, level.current))
      const lead = filling ? LEAD_MS / holdMs : 0
      liquid.current?.level(100 * Math.min(1, level.current + lead))
      if (filling ? level.current < 1 : level.current > 0) frame = requestAnimationFrame(step)
    }
    if (filling || level.current > 0) frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [filling, holdMs])

  return (
    <HeartGlass>
      <SloshGauge
        handle={liquid}
        defaultValue={0}
        width={WIDTH}
        height={HEIGHT}
        radius={0}
        ticks={0}
        showValue={false}
        glassColor="transparent"
        liquidColor="#ff78be"
        tilt={0.5}
        viscosity={0.3}
      />
    </HeartGlass>
  )
})

/** Le cœur plein qui avale la photo, une fois « Waouh » validé. */
export function FullHeart() {
  return (
    <HeartGlass full>
      <span className="love-flask-full" />
    </HeartGlass>
  )
}

function HeartGlass({ full, children }: { full?: boolean; children: React.ReactNode }) {
  const shade = useId()
  return (
    <span
      className={full ? 'love-flask full' : 'love-flask'}
      style={{ width: WIDTH, height: HEIGHT }}
      aria-hidden="true"
    >
      <span className="love-flask-liquid" style={{ clipPath: SHAPE }}>
        {children}
      </span>
      <svg viewBox="0 0 48 44" width={WIDTH} height={HEIGHT} aria-hidden="true">
        <defs>
          <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#8e1d5c" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <path d={HEART} fill={`url(#${shade})`} />
        <path d="M9 9.5C10.5 7 13 6 15.5 6.4" className="love-flask-shine" />
        <path d={HEART} className="love-flask-rim" />
      </svg>
    </span>
  )
}
