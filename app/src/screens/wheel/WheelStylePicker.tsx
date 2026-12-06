import { setWheelStyle, useWheelStyle } from '../../lib/useWheelStyle'
import { WHEEL_STYLES, type WheelStyleId } from '../../lib/wheelStyles'

/** Petit dessin de chaque style : le doigt (point blanc) et les cases autour. */
function Schematic({ id }: { id: WheelStyleId }) {
  const dots = (count: number, radius: number, from: number, sweep: number) =>
    Array.from({ length: count }, (_, index) => {
      const angle = ((from + (sweep * index) / Math.max(1, count - (sweep >= 360 ? 0 : 1))) * Math.PI) / 180
      return { x: 40 + Math.cos(angle) * radius, y: 40 + Math.sin(angle) * radius }
    })
  return (
    <svg viewBox="0 0 80 80" className={`style-schematic is-${id}`} aria-hidden="true">
      {(id === 'fan' || id === 'glass') &&
        dots(5, 26, -170, 160).map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x + 10} cy={dot.y + 14} r="7" className="dot" />
        ))}
      {id === 'ring' &&
        dots(8, 26, -90, 360).map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r="6" className="dot" />
        ))}
      {(id === 'arc' || id === 'arc-glass') &&
        dots(4, 40, 135, 90).map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x + 40} cy={dot.y} r="9" className="dot" />
        ))}
      {id === 'option' &&
        [-2, -1, 0, 1, 2].map((step) => (
          <rect
            key={step}
            x={22 + step * step * 4}
            y={36 + step * 13}
            width={step === 0 ? 40 : 32}
            height={step === 0 ? 10 : 7}
            rx="4"
            className="dot"
            opacity={1 - Math.abs(step) * 0.3}
          />
        ))}
      <circle
        cx={id === 'ring' ? 40 : id === 'arc' || id === 'arc-glass' ? 68 : 50}
        cy={id === 'ring' ? 40 : id === 'arc' || id === 'arc-glass' ? 62 : 54}
        r="4"
        className="finger"
      />
    </svg>
  )
}

/**
 * Le choix du style de roue (retour du 06/12). Le choix est gardé sur l'appareil : chacun
 * peut essayer sans changer la roue de l'autre.
 */
export function WheelStylePicker({ onPicked }: { onPicked: (label: string) => void }) {
  const current = useWheelStyle()
  return (
    <div className="style-picker" role="radiogroup" aria-label="Style de roue">
      {WHEEL_STYLES.map((style) => (
        // biome-ignore lint/a11y/useSemanticElements: cartes cliquables, plus simples en boutons
        <button
          key={style.id}
          type="button"
          role="radio"
          aria-checked={style.id === current}
          className={style.id === current ? 'style-card chosen' : 'style-card'}
          onClick={() => {
            setWheelStyle(style.id)
            onPicked(style.label)
          }}
        >
          <Schematic id={style.id} />
          <span className="style-text">
            <strong>{style.label}</strong>
            <small>{style.hint}</small>
          </span>
        </button>
      ))}
      <p className="wheel-hint">Le choix vaut pour ce téléphone.</p>
    </div>
  )
}
