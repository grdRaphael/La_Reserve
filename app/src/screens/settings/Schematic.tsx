import type { WheelStyleId } from '../../lib/wheelStyles'

/** Petit dessin de chaque style : le doigt (point blanc) et les cases autour. */
export function Schematic({ id }: { id: WheelStyleId }) {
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
      <circle
        cx={id === 'ring' ? 40 : id === 'arc' || id === 'arc-glass' ? 68 : 50}
        cy={id === 'ring' ? 40 : id === 'arc' || id === 'arc-glass' ? 62 : 54}
        r="4"
        className="finger"
      />
    </svg>
  )
}
