// Coordonnées de l’illustration 1024 × 1536. Seule la zone d’eau a un canevas.
const tau = Math.PI * 2
const phase = (x: number) => x - Math.floor(x)
type Ctx = CanvasRenderingContext2D
type Point = [number, number]

function oval(c: Ctx, x: number, y: number, rx: number, ry: number, angle = 0) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, angle, 0, tau)
  c.fill()
}

// Trajectoires de part et d’autre de la lame. Accélération après le seuil.
function fall(c: Ctx, t: number, top: boolean) {
  const x = top ? 201 : 238
  const y = top ? 554 : 776
  const scale = top ? 0.74 : 1
  const point = (lane: number, u: number): Point => {
    const f = u * u
    const px = top
      ? 145 + 51 * lane + (35 - 21 * lane) * (1 - (1 - u) ** 4) + 10 * u
      : 145 + 84 * lane + (35 - 12 * lane) * (1 - (1 - u) ** 4) + 16 * u
    return [
      px + Math.sin(9 * lane + u * 5 + t * tau) * 1.6,
      (top ? 454 : 636) + 9 * lane + (top ? 88 : 128) * (0.38 * u + 0.62 * f),
    ]
  }
  c.save()
  c.clip(
    new Path2D(
      top
        ? 'M141 455 Q143 448 151 450 C194 458 215 444 222 491 L226 547 L178 547 Q177 471 158 466 Q141 461 141 455Z'
        : 'M137 637 Q163 626 215 630 Q253 640 259 671 Q269 704 270 764 L188 764 Q187 675 172 658 Q162 649 137 637Z',
    ),
  )
  for (let i = 0; i < 14; i++) {
    const u = phase((t * (9 + (i % 5))) / 8 + i * 0.38197)
    const lane = phase(i * 0.61803 + 0.09 * i + 0.03)
    const length = 0.22 + 0.11 * (i % 3)
    const head = u * (1 + length)
    const width = scale * (i % 4 === 0 ? 6 : 2.9)
    c.beginPath()
    for (const dir of [-1, 1]) {
      for (let j = 0; j <= 12; j++) {
        const a = dir === 1 ? j / 12 : 1 - j / 12
        const v = Math.max(0, Math.min(1, head - a * length))
        const [px, py] = point(lane, v)
        c.lineTo(px + dir * width * Math.sin(a * Math.PI), py)
      }
    }
    c.fillStyle = i % 4 === 0 ? '#007986' : '#e2fff7'
    c.globalAlpha = (i % 4 === 0 ? 0.19 : 0.67) * Math.sin(u * Math.PI) ** 0.6
    c.fill()
  }
  c.restore()
  c.save()
  c.translate(x, y)
  c.scale(top ? scale : 0.83, scale)
  // Les gouttes partent du point d’impact et retombent dans le bouillon.
  for (let i = 0; i < 10; i++) {
    const s = i % 2 === 0 ? 1 : -1
    const u = phase((t * (9 + (i % 4))) / 8 + i * 0.37)
    const h = 17 + ((i * 19) % 31)
    const vx = s * (18 + i * 2)
    const r = (2.8 + (i % 3)) * Math.sin(Math.PI * u) ** 0.65
    c.fillStyle = i % 3 ? '#efffff' : '#9af9f8'
    oval(
      c,
      s * (9 + 2 * i) + vx * u,
      -5 - 4 * h * u * (1 - u),
      r,
      1.45 * r,
      Math.atan2(-vx, 4 * h * (2 * u - 1)),
    )
  }
  for (let i = 0; i < 9; i++) {
    const k = phase((t * (7 + (i % 4))) / 8 + i * 0.39)
    const w = 1 - Math.abs(i - 4) / 5
    const r = (6 + w * 8) * (1 + 0.23 * Math.sin(tau * k))
    c.fillStyle = i % 2 ? '#f4fff9' : '#d6fffc'
    oval(c, (i - 4) * 12, -2 - w * 10 + 4 * Math.sin(k * tau), r * 1.14, r * 0.81)
  }
  c.restore()
}

function ripple(c: Ctx, x: number, y: number, rx: number, ry: number, u: number, strength: number) {
  c.lineCap = 'round'
  c.lineWidth = 3.6 - u * 1.8
  c.globalAlpha = strength * Math.sin(Math.PI * u)
  c.strokeStyle = '#e6fffa'
  for (const [a, b] of [
    [0.06, 1.16],
    [1.35, 2.93],
    [3.58, 4.35],
    [4.54, 5.85],
  ]) {
    c.beginPath()
    c.ellipse(x, y, rx, ry, 0, a + 0.16 * u, b + 0.16 * u)
    c.stroke()
  }
}

const surface = new Path2D(
  'M163 557 Q203 533 281 560 Q245 570 197 577Z M183 608 Q241 590 291 598 Q230 605 215 631 L236 644 L145 636 Q147 620 183 608Z M194 782 L308 771 Q235 830 268 841 Q314 851 391 872 Q345 914 286 909 Q194 907 135 884 L147 831 Q195 815 194 782Z M152 886 C177 857 405 882 461 927 L446 951 L420 910 L366 929 L357 963 Q261 999 164 967 L227 954 L223 934 L189 928 L179 907 L149 910Z',
)
const currents = [
  new Path2D('M291 589 Q178 606 169 620 Q159 633 209 649'),
  new Path2D('M278 587 Q220 601 207 614 Q195 626 237 651'),
  new Path2D('M216 775 Q224 812 150 831 Q115 864 187 873'),
  new Path2D('M268 783 Q180 825 253 851 Q321 871 437 890'),
]
export function paintWater(c: Ctx, t: number) {
  c.clearRect(0, 0, 400, 600)
  c.save()
  c.translate(-112, -432)
  c.save()
  c.clip(surface)
  c.strokeStyle = '#b9fffb'
  c.lineCap = 'round'
  for (const [i, line] of currents.entries()) {
    c.setLineDash([19, 58])
    c.lineDashOffset = -t * (i < 2 ? 154 : 77) + i * 17
    c.lineWidth = i < 2 ? 4 : 3
    c.globalAlpha = 0.46
    c.stroke(line)
  }
  c.setLineDash([])
  for (let i = 0; i < 3; i++) {
    const u = phase((t * 3) / 8 + i / 3)
    ripple(c, 239, 773 + 26 * u, 24 + 96 * u, 4 + 19 * u, u, 0.79)
    ripple(c, 205, 552 + 16 * u, 23 + 55 * u, 5 + 9 * u, u, 0.8)
    const p = phase(t / 4 + i / 3)
    ripple(c, 280, 930, 39 + 144 * p, 12 + 45 * p, p, 0.67)
  }
  for (let i = 0; i < 14; i++) {
    const u = phase((t * (4 + (i % 3))) / 8 + i * 0.378)
    const m = Math.sin(u * Math.PI)
    c.globalAlpha = m * 0.88
    c.fillStyle = '#edfff1'
    oval(c, 153 + ((i * 83) % 282) + u * 22, 850 + ((i * 73) % 125) + Math.sin(u * tau) * 3, 12 * m, 2 * m)
  }
  c.restore()
  fall(c, t + 0.23, true)
  fall(c, t, false)
  c.restore()
}

export function animateWater(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')
  if (!c) return
  let elapsed = 0,
    last = 0,
    id = 0
  function tick(now: number) {
    if (!c) return
    if (now - last >= 1000 / 30 - 1) {
      elapsed += Math.min(60, now - last)
      last = now
      paintWater(c, elapsed / 1000)
    }
    id = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(id)
    last = performance.now()
    if (!document.hidden) id = requestAnimationFrame(tick)
  }
  sync()
  document.addEventListener('visibilitychange', sync)
  return () => {
    document.removeEventListener('visibilitychange', sync)
    cancelAnimationFrame(id)
    c.clearRect(0, 0, 400, 600)
  }
}
