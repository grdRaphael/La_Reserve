import type { CSSProperties } from 'react'
import type { IslandId, IslandRocks, IslandSky } from '../../../shared/islandLook'

/**
 * Le décor autour des îles (prototype « Ciels de la pousse » de Codex, 18/12) : un ciel qui
 * remplit tout l'écran, des nuages qui passent lentement et de petits rochers qui flottent,
 * chacun à son rythme. Les dessins des rochers et des nuages viennent du prototype ; les deux
 * ciels peints sont servis au seul compte admin, comme les îles.
 */

/** Le haut et le bas de chaque ciel : la barre d'état et le bas de l'écran les reprennent. */
export const SKY_EDGES: Record<Exclude<IslandSky, 'original'>, { top: string; bottom: string }> = {
  azur: { top: '#47abfc', bottom: '#d9d7f6' },
  archipel: { top: '#aeaef3', bottom: '#ddb0d5' },
  lilas: { top: '#b2b7f5', bottom: '#f3bfd8' },
}

export const SKY_LABELS: Record<IslandSky, string> = {
  original: 'Original',
  azur: 'Azur',
  archipel: 'Archipel',
  lilas: 'Lilas',
}

function Cloud({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 240 74" aria-hidden="true">
      <path
        fill="#fff3e1"
        d="M1 54Q19 50 33 49Q41 35 61 39C62 20 85 10 101 19C120-10 173 1 173 30Q197 20 209 44Q225 43 239 54Q186 75 110 72Q34 69 1 54Z"
      />
      <path
        fill="#f3def0"
        d="M1 54Q37 51 69 53Q77 43 94 46Q118 27 144 47Q159 45 169 56Q198 52 239 54Q191 76 103 72Q36 69 1 54Z"
      />
      <path fill="#fffdf3" d="M67 31Q77 12 103 21Q116 3 133 5Q112 10 107 27Q87 21 67 31Z" />
    </svg>
  )
}

function Wisp({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 220 32" aria-hidden="true">
      <path
        fill="#fffaea"
        d="M0 28Q46 25 61 23Q68 17 81 20Q93 10 107 15Q128-4 148 10Q170 6 182 22L219 27Q121 36 0 28Z"
      />
    </svg>
  )
}

/** Le ciel : l'image (ou le dégradé lilas) et ses nuages, derrière tout le reste. */
export function Sky({ sky }: { sky: Exclude<IslandSky, 'original'> }) {
  return (
    <div className="island-sky" aria-hidden="true">
      <div className="island-sky-image" />
      {sky === 'lilas' ? (
        <div className="island-clouds">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Cloud key={n} className={`island-cloud island-cloud-${n}`} />
          ))}
        </div>
      ) : (
        <div className="island-clouds">
          <Wisp className="island-wisp island-wisp-1" />
          <Wisp className="island-wisp island-wisp-2" />
        </div>
      )}
    </div>
  )
}

function Chip() {
  return (
    <svg viewBox="0 0 54 48" aria-hidden="true">
      <path
        d="M4 13Q3 10 7 9L25 3Q28 2 31 4L49 13Q52 14 51 19L46 33Q45 36 41 37L24 45Q20 46 16 42L6 32Z"
        fill="#db8147"
        stroke="#74371f"
        strokeWidth="3.1"
        strokeLinejoin="round"
      />
      <path fill="#f9b565" d="M6 12L27 4L49 15L22 24Z" />
      <path fill="#a95634" d="M22 24L49 16L44 34L22 44Z" />
      <path fill="#ffd58d" d="M6 12L26 4L21 8L10 12L22 23Z" />
    </svg>
  )
}

function Skerry() {
  return (
    <svg viewBox="0 0 104 73" aria-hidden="true">
      <path
        fill="#d77a46"
        stroke="#6f321c"
        strokeWidth="4"
        d="M6 25L19 49Q24 55 38 56Q55 77 63 65L74 55Q94 47 97 25Z"
      />
      <path fill="#f5a450" d="M28 34L62 32L65 50L55 65L40 53Z" />
      <path fill="#a75030" d="M70 34L92 30L80 49L65 56Z" />
      <path
        fill="#bdc634"
        stroke="#653419"
        strokeWidth="4"
        d="M5 22Q14 9 40 11Q77 4 97 19Q108 32 80 33Q59 41 45 36Q28 39 20 33Q1 32 5 22Z"
      />
      <path fill="#e1dc45" d="M9 22Q22 12 44 14Q76 8 95 21Q70 36 9 22Z" />
      <path fill="#8b9b25" d="M56 23Q38 22 40 14Q49 12 56 23Q46 5 56 3Q61 6 60 18Q71 5 74 13Q74 20 56 23" />
    </svg>
  )
}

/**
 * Un rocher : sa place (x, y en % de la zone de l'île), sa largeur (% de l'écran), sa rotation,
 * son opacité (la profondeur), la durée de son va-et-vient, son amplitude, et s'il porte de l'herbe.
 */
type Stone = [x: number, y: number, w: number, r: number, o: number, t: number, a: number, green?: 1]

/**
 * Les rochers de chaque île, du plus important au plus discret : « quelques-uns » en montre le
 * début, « beaucoup » toute la liste. La petite pousse en a beaucoup autour d'elle ; les grandes
 * îles, qui prennent presque tout l'écran, n'en gardent que sur les bords.
 */
const SMALL: Stone[] = [
  [20, 34, 5.1, -13, 0.75, 7, 5],
  [77, 61, 8.5, 6, 0.94, 9, 7, 1],
  [74, 69, 3.2, 16, 0.85, 6, 6],
  [64, 21, 3.6, 18, 0.5, 10, 4],
  [26, 74, 6, -24, 0.72, 8, 6],
  [15, 56, 3.2, 9, 0.57, 11, 6],
  [73, 33, 6.8, 11, 0.59, 12, 8, 1],
  [36, 25, 3, -19, 0.72, 8, 5],
  [58, 77, 4.6, 9, 0.64, 9, 8],
  [18, 66, 9.4, -8, 0.75, 11, 7, 1],
  [33, 64, 2.7, 23, 0.82, 8, 4],
  [53, 15, 2.3, -9, 0.45, 10, 6],
  [83, 46, 3.2, 9, 0.65, 6, 4],
]
const MEDIUM: Stone[] = [
  [11, 12, 5, -13, 0.75, 7, 5],
  [87, 20, 8, 6, 0.9, 9, 7, 1],
  [7, 63, 4, 9, 0.6, 11, 6],
  [91, 71, 3.6, 16, 0.8, 6, 6],
  [31, 7, 3, -19, 0.7, 8, 5],
  [70, 6, 3.2, 18, 0.5, 10, 4],
  [14, 88, 9, -8, 0.75, 11, 7, 1],
  [85, 90, 4.5, 9, 0.64, 9, 8],
]
const LARGE: Stone[] = [
  [7, 86, 8, -8, 0.8, 11, 7, 1],
  [93, 80, 4, 9, 0.7, 9, 6],
  [90, 95, 3, 16, 0.6, 8, 5],
  [16, 99, 3.4, -19, 0.65, 10, 4],
  [96, 62, 2.6, 18, 0.5, 12, 5],
]
const ULTIMATE: Stone[] = [
  [7, 87, 7, -8, 0.8, 11, 7, 1],
  [93, 82, 3.6, 9, 0.7, 9, 6],
  [15, 99, 3, -19, 0.6, 10, 4],
]
const STONES: Record<IslandId, Stone[]> = {
  pousse: SMALL,
  ombre: MEDIUM,
  baobab: LARGE,
  rives: LARGE,
  refuge: ULTIMATE,
}
const COUNT: Record<IslandId, Record<IslandRocks, number>> = {
  pousse: { none: 0, few: 5, many: 13 },
  ombre: { none: 0, few: 4, many: 8 },
  baobab: { none: 0, few: 3, many: 5 },
  rives: { none: 0, few: 3, many: 5 },
  refuge: { none: 0, few: 2, many: 3 },
}

/** Les rochers d'une île, derrière elle : elle les cache s'ils se croisent, jamais l'inverse. */
export function Rocks({ island, rocks }: { island: IslandId; rocks: IslandRocks }) {
  const stones = STONES[island].slice(0, COUNT[island][rocks])
  if (stones.length === 0) return null
  return (
    <div className="island-rocks" aria-hidden="true">
      {stones.map(([x, y, w, r, o, t, a, green], i) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: une liste fixe, jamais réordonnée.
          key={i}
          className="island-rock"
          style={
            {
              '--x': `${x}%`,
              '--y': `${y}%`,
              '--w': `${w}%`,
              '--r': `${r}deg`,
              '--o': o,
              '--t': `${t}s`,
              '--d': `-${(i * 1.73).toFixed(2)}s`,
              '--amp': `${a}px`,
            } as CSSProperties
          }
        >
          {green ? <Skerry /> : <Chip />}
        </i>
      ))}
    </div>
  )
}
