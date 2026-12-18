import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { IslandId } from '../../../shared/islandLook'
import { animateWater } from './water'
import './island.css'

/**
 * Les illustrations validées (Codex, 18/12), servies au seul compte admin depuis R2 : elles ne sont
 * ni dans le dépôt public ni dans les fichiers de l'app (voir server/routes/islands.ts). Les
 * PNG d'origine sont devenus des WebP sans perte, identiques au pixel près.
 */
const art = (name: string) => `/api/islands/art/${name}`
/** Le détourage d'une île : le dessin reste intact, ce masque cache son fond rose (scripts/island_masks.py). */
const cutout = (src: string) => src.replace(/\.webp$/, '-masque.webp')
const sprout = art('02-La-pousse.webp')
const shade = art('03-La-premiere-ombre.webp')
const river = art('04-Les-deux-rives.webp')
const tree = art('05-Le-baobab.webp')
const lodge = art('08-Le-refuge-du-baobab.webp')
const gf = art('Girafe.svg')
const ga = art('Girafe-animee.svg')
const hf = art('Hippopotame.svg')
const ha = art('Hippopotame-anime.svg')
const lf = art('Lion.svg')
const la = art('Lion-anime.svg')
const zf = art('Zebre.svg')
const za = art('Zebre-anime.svg')

const animals = {
  lion: ['Lion', lf, la],
  zebre: ['Zèbre', zf, za],
  girafe: ['Girafe', gf, ga],
  hippopotame: ['Hippopotame', hf, ha],
}
export type Animal = keyof typeof animals
// Point d’appui au sol (centre, bas), puis largeur dans le dessin original.
type Positions = Partial<Record<Animal, [number, number, number]>>
// bg : la couleur du fond du dessin, reprise par la page pour que le cadre de l'image ne se voie pas.
// box : là où l'île est dessinée (gauche, droite, haut, bas, en fractions du dessin), d'après son masque.
type Scene = {
  id: IslandId
  name: string
  level: string
  art: string
  bg: string
  box: [number, number, number, number]
  /** Une grande île : sa taille se règle sur la largeur de l'écran, qu'elle occupe presque toute. */
  wide?: true
  spots: Positions
}
export const scenes: Scene[] = [
  {
    id: 'pousse',
    name: 'La pousse',
    bg: '#eecef2',
    level: 'Niveau 1',
    art: sprout,
    box: [0.2705, 0.7285, 0.431, 0.5983],
    spots: { lion: [462, 783, 255] },
  },
  {
    id: 'ombre',
    name: 'La première ombre',
    bg: '#eacaed',
    level: 'Niveau 2',
    art: shade,
    box: [0.1025, 0.8955, 0.1947, 0.7812],
    spots: { zebre: [365, 817, 305], lion: [665, 915, 315] },
  },
  {
    id: 'baobab',
    name: 'Le baobab',
    bg: '#eac7ee',
    level: 'Niveau 3',
    art: tree,
    box: [0.0176, 0.9873, 0.0078, 0.9831],
    wide: true,
    spots: {
      girafe: [230, 681, 218],
      zebre: [780, 862, 306],
      hippopotame: [330, 955, 210],
      lion: [550, 1124, 346],
    },
  },
  {
    id: 'rives',
    name: 'Les deux rives',
    bg: '#ecc9ee',
    level: 'Variante · Niveau 3',
    art: river,
    box: [0.0127, 0.9883, 0.0111, 0.9805],
    wide: true,
    spots: {
      girafe: [268, 574, 199],
      zebre: [799, 825, 279],
      hippopotame: [246, 938, 240],
      lion: [628, 1065, 320],
    },
  },
  {
    id: 'refuge',
    name: 'Le refuge du baobab',
    bg: '#ebc6ef',
    level: 'Niveau ultime',
    art: lodge,
    box: [0.0176, 0.9863, 0.0078, 0.9824],
    wide: true,
    spots: {
      girafe: [403, 619, 176],
      zebre: [781, 849, 296],
      hippopotame: [327, 957, 201],
      lion: [570, 1123, 342],
    },
  },
]
export const refuge = scenes.length - 1
export function useMotion() {
  const [reduce, set] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => set(media.matches)
    change()
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return !reduce
}
function Water() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) return animateWater(ref.current)
  }, [])
  return <canvas ref={ref} width={400} height={600} />
}
type Props = {
  index: number
  playing: boolean
  fauna: boolean
  zoom: boolean
  visible?: (id: Animal) => boolean
  onSelect?: (id: Animal) => void
  /** Sur un ciel : l'île détourée, sans son fond rose. */
  cut?: boolean
  /** La taille de l'île, en % de sa taille d'origine (réglages « Apparence de la Réserve »). */
  size?: number
}
export function Island({ index, playing, fauna, zoom, visible, onSelect, cut = false, size = 100 }: Props) {
  const scene = scenes[index]
  const [loaded, setLoaded] = useState('')
  const ready = loaded === scene.art
  const [, , top, bottom] = scene.box
  // Le dessin reste centré dans sa zone ; trop grand, il garde son sommet visible et descend
  // derrière le choix de l'île (voir journal.css).
  const frame = {
    '--zoom': size / 100,
    '--c': (top + bottom) / 2,
    '--t': top,
  } as CSSProperties
  const land = cut
    ? ({
        maskImage: `url(${cutout(scene.art)})`,
        WebkitMaskImage: `url(${cutout(scene.art)})`,
      } as CSSProperties)
    : undefined
  return (
    <div
      className="island-frame"
      data-detail={zoom}
      data-cut={cut}
      data-wide={scene.wide === true}
      style={frame}
    >
      <div className="island-art">
        <img
          key={scene.name}
          className="island-land"
          style={land}
          src={scene.art}
          alt={scene.name}
          onLoad={() => setLoaded(scene.art)}
          draggable={false}
        />
        {ready && playing && index === refuge && <Water />}
        {ready &&
          fauna &&
          !zoom &&
          (Object.keys(scene.spots) as Animal[]).map((id) => {
            const position = scene.spots[id]
            if (!position || visible?.(id) === false) return null
            const [x, y, w] = position
            const [label, still, active] = animals[id]
            const style = { left: `${x / 10.24}%`, top: `${y / 15.36}%`, width: `${w / 10.24}%` }
            const art = <img key={id} src={playing ? active : still} draggable={false} alt={label} />
            return onSelect ? (
              <button
                className="island-animal"
                type="button"
                key={id}
                style={style}
                data-id={id}
                onClick={() => onSelect(id)}
                aria-label={`Dossier ${label}`}
              >
                {art}
              </button>
            ) : (
              <span className="island-animal" key={id} style={style} data-id={id}>
                {art}
              </span>
            )
          })}
      </div>
    </div>
  )
}
