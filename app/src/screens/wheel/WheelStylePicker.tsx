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
      {id === 'pie' && (
        <>
          <path d="M40 40 L40 6 A34 34 0 0 1 64 16 Z" className="wedge" />
          {dots(8, 24, -90, 360).map((dot) => (
            <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r="5" className="dot" />
          ))}
        </>
      )}
      {id === 'ray-slices' &&
        Array.from({ length: 6 }, (_, index) => {
          const a = (index * 60 * Math.PI) / 180
          const b = ((index + 1) * 60 * Math.PI) / 180
          const point = (angle: number, r: number) =>
            `${40 + Math.cos(angle) * r} ${40 + Math.sin(angle) * r}`
          return (
            <path
              key={`slice-${a}`}
              d={`M${point(a, 12)} L${point(a, 34)} A34 34 0 0 1 ${point(b, 34)} L${point(b, 12)} A12 12 0 0 0 ${point(a, 12)} Z`}
              className={index === 1 ? 'slice on' : 'slice'}
            />
          )
        })}
      {id === 'ray-bubbles' &&
        dots(5, 27, -90, 180).map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x - 8} cy={dot.y} r="7.5" className="dot frost" />
        ))}
      <circle
        cx={id === 'fan' || id === 'glass' ? 50 : id === 'ray-bubbles' ? 32 : 40}
        cy={id === 'fan' || id === 'glass' ? 54 : 40}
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
            {style.library && <em>Bibliothèque : {style.library}</em>}
          </span>
        </button>
      ))}
      <p className="wheel-hint">
        Le choix vaut pour ce téléphone. Les styles Pie Menu et ray-menu n’ont pas l’appui long (options d’une
        case).
      </p>
    </div>
  )
}
