import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { CARD_MAX_WIDTH, CARD_RATIO, cardSize, isLightColor } from '../../lib/cardColor'
import { cardPose, GRID_GAP, gridCardSize, gridPose, gridRows, slotOf } from '../../lib/handLayout'
import type { ChosenSubject } from '../../lib/sortFlow'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { capturePointer, TAP_DISTANCE } from '../../lib/swipe'
import { isThrow, landing, type Point, toPercent, velocityOf } from '../../lib/throw'
import { useFloatingIcons } from '../../lib/useFloatingIcons'
import { Emoji, fluentizeElement } from '../../ui/Emoji'
import { CardFace } from './CardFace'

gsap.registerPlugin(useGSAP, MotionPathPlugin)

/** Nombre de cartes en main (la roue s'ouvre en touchant la photo). */
export const HAND_SIZE = 5

/** Les sujets probables ; un sujet choisi par la roue prend la place de la dernière carte. */
export function cardsInHand(suggestions: SubjectOption[], all: SubjectOption[], chosenIds: Set<string>) {
  const extra = all.filter(
    (subject) => chosenIds.has(subject.id) && !suggestions.some((s) => s.id === subject.id),
  )
  const kept = suggestions.slice(0, Math.max(0, HAND_SIZE - extra.length))
  return [...kept, ...extra]
}

/** Le temps de voir la photo et la main avant que l'IA joue sa carte. */
const AUTO_PLAY_DELAY = 650

/** Une carte jouée (sujet posé) reste en main, un peu sortie du jeu. */
const PLAYED_LIFT = 14

function photoBox() {
  return document.querySelector('.sort-card.on-top')?.getBoundingClientRect() ?? null
}

/** Durée d'une animation, presque nulle si l'iPhone demande de réduire les animations. */
function seconds(value: number) {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : value
}

/**
 * L'étiquette jaillit de la carte et file en courbe jusqu'à la photo, où l'autocollant se
 * colle (retour du 04/12 : la carte, elle, reste dans la main). `onLand` à l'arrivée.
 */
function launchToken(subject: SubjectOption, from: Point, to: Point, onLand: () => void) {
  const token = document.createElement('div')
  token.className = 'card-token'
  token.textContent = subject.emoji ?? '🏷️'
  fluentizeElement(token)
  token.style.left = `${from.x}px`
  token.style.top = `${from.y}px`
  token.style.setProperty('--token-color', subject.color ?? '#F2A93B')
  document.body.append(token)
  const dx = to.x - from.x
  const dy = to.y - from.y
  // Une courbe qui monte un peu plus haut que la cible, puis redescend dessus.
  const peak = { x: dx * 0.45, y: Math.min(dy, 0) - 70 }
  const timeline = gsap.timeline({
    onComplete: () => {
      token.remove()
      onLand()
    },
  })
  timeline
    .fromTo(
      token,
      { scale: 0.6, opacity: 0 },
      { scale: 1.25, opacity: 1, duration: seconds(0.12), ease: 'back.out(3)' },
    )
    .to(token, {
      motionPath: { path: [{ x: 0, y: 0 }, peak, { x: dx, y: dy }], curviness: 1.3 },
      duration: seconds(0.42),
      ease: 'power1.inOut',
    })
    .to(token, { scale: 0.7, duration: seconds(0.42), ease: 'power1.in' }, '<')
}

type Drag = {
  id: string
  startX: number
  startY: number
  moved: boolean
  samples: { x: number; y: number; t: number }[]
}

/**
 * La main (ticket n°30), comme un éventail de cartes à jouer qui occupe toute la largeur :
 * les sujets les plus probables pour la photo. Toucher une carte : elle se tasse comme un
 * tampon qu'on presse, et son étiquette file en courbe se coller sur la photo. On peut
 * aussi tirer la carte et la lancer d'une pichenette, ou la lâcher sur la photo à l'endroit
 * voulu. Une carte jouée reste en main, un peu sortie, avec un ✓ ; la retoucher retire le
 * sujet. Animations : GSAP.
 */
export function Hand({
  cards,
  counts,
  chosenIds,
  nextSpot,
  shinyId = null,
  autoPlay = null,
  layout = 'fan',
  calling = false,
  onLaunch,
  onLand,
  onToggle,
}: {
  cards: SubjectOption[]
  /** Combien de photos a déjà chaque sujet (null : pas encore su). */
  counts: Record<string, number> | null
  chosenIds: Set<string>
  /** Le sujet reconnu par l'IA (ticket n°43) : sa carte brille, avec un petit ✨. */
  shinyId?: string | null
  /** Mode automatique de l'IA : la carte à jouer toute seule, et la photo concernée. */
  autoPlay?: { id: string; key: string } | null
  /** Où se colle une carte simplement touchée (place libre sur la photo, en %). */
  nextSpot: Point
  /**
   * « fan » : l'éventail du téléphone, en bas. « grid » : sur ordinateur (ticket n°31), une
   * grille droite dans la colonne de droite, chaque carte avec son numéro de touche.
   */
  layout?: 'fan' | 'grid'
  /** Une photo revient pour être taguée : les cartes sautillent pour se faire voir. */
  calling?: boolean
  /** L'étiquette s'envole : elle compte déjà, même si la photo part avant qu'elle ne se colle. */
  onLaunch: (subject: SubjectOption, via: ChosenSubject['via'], at: Point) => void
  /** Elle se colle. */
  onLand: (subject: SubjectOption, via: ChosenSubject['via'], at: Point) => void
  onToggle: (
    subject: SubjectOption,
    via: ChosenSubject['via'],
    element: HTMLElement | null,
    at?: { x: number; y: number },
  ) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const elements = useRef(new Map<string, HTMLButtonElement>())
  const dealt = useRef(new Set<string>())
  const drag = useRef<Drag | null>(null)
  /** Cartes qu'on vient de tirer : le « clic » qui suit ne compte pas. */
  const busy = useRef(new Set<string>())
  const [available, setAvailable] = useState(343)
  const [availableHeight, setAvailableHeight] = useState(600)
  const grid = layout === 'grid'
  const size = grid
    ? {
        ...gridCardSize(available, availableHeight, cards.length, CARD_MAX_WIDTH, CARD_RATIO),
        spacing: 0,
      }
    : cardSize(available, cards.length)
  const floating = useFloatingIcons()
  const cardsKey = cards.map((card) => card.id).join('|')
  const chosenKey = [...chosenIds].sort().join('|')

  // Largeur disponible : les cartes s'agrandissent pour occuper toute la main.
  useLayoutEffect(() => {
    const element = container.current
    if (!element) return
    // Un peu de marge : les cartes des bords sont inclinées et ne doivent pas sortir de l'écran.
    // En grille, la colonne entière (sa hauteur vient de la place que lui laisse l'écran).
    const measure = () => {
      const box = element.parentElement ?? element
      const style = getComputedStyle(box)
      setAvailable(element.clientWidth - (grid ? 8 : 34))
      setAvailableHeight(
        box.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom) - 8,
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (element.parentElement) observer.observe(element.parentElement)
    return () => observer.disconnect()
  }, [grid])

  const restingPose = (id: string) => {
    const rank = cards.findIndex((card) => card.id === id)
    const pose = grid
      ? gridPose(rank, cards.length, size)
      : cardPose(slotOf(rank, cards.length), cards.length, size.spacing)
    return chosenIds.has(id) ? { ...pose, y: pose.y - PLAYED_LIFT } : pose
  }

  // Distribution : les nouvelles cartes arrivent du bas l'une après l'autre ; les autres
  // glissent à leur place. Une carte jouée se soulève un peu.
  useGSAP(
    () => {
      let order = 0
      for (const card of cards) {
        const element = elements.current.get(card.id)
        if (!element || busy.current.has(card.id)) continue
        const pose = restingPose(card.id)
        if (!dealt.current.has(card.id)) {
          dealt.current.add(card.id)
          gsap.set(element, {
            x: pose.x,
            y: pose.y + 170,
            rotation: pose.rotation * 3,
            scale: 0.85,
            opacity: 0,
          })
          gsap.to(element, {
            ...pose,
            scale: 1,
            opacity: 1,
            duration: seconds(0.5),
            ease: 'back.out(1.4)',
            delay: order * 0.06,
          })
          order += 1
        } else {
          gsap.to(element, { ...pose, scale: 1, opacity: 1, duration: seconds(0.35), ease: 'back.out(1.6)' })
        }
      }
      for (const id of [...dealt.current]) if (!cards.some((card) => card.id === id)) dealt.current.delete(id)
    },
    { dependencies: [cardsKey, chosenKey, size.spacing, size.width, grid], scope: container },
  )

  /** La carte se tasse comme un tampon pressé, puis l'étiquette part se coller sur la photo. */
  const stamp = (
    subject: SubjectOption,
    element: HTMLButtonElement,
    target: Point,
    at: Point,
    via: ChosenSubject['via'] = 'suggestion',
  ) => {
    const emoji = element.querySelector('.hand-emoji')?.getBoundingClientRect()
    const from = emoji
      ? { x: emoji.left + emoji.width / 2, y: emoji.top + emoji.height / 2 }
      : { x: target.x, y: target.y + 200 }
    gsap
      .timeline()
      .to(element, { scaleY: 0.9, scaleX: 1.06, duration: seconds(0.08), ease: 'power2.out' })
      .to(element, { scaleY: 1, scaleX: 1, duration: seconds(0.5), ease: 'elastic.out(1.2, 0.4)' })
    onLaunch(subject, via, at)
    launchToken(subject, from, target, () => onLand(subject, via, at))
  }

  /** Touchée : l'étiquette part se coller à la prochaine place libre ; déjà jouée : on la reprend. */
  const play = (
    subject: SubjectOption,
    element: HTMLButtonElement,
    via: ChosenSubject['via'] = 'suggestion',
  ) => {
    if (busy.current.has(subject.id)) return
    if (chosenIds.has(subject.id)) {
      gsap.fromTo(
        element,
        { rotation: '-=5' },
        { rotation: '+=5', duration: seconds(0.4), ease: 'elastic.out(1.2, 0.3)' },
      )
      onToggle(subject, 'suggestion', element)
      return
    }
    const photo = photoBox()
    if (!photo) {
      onToggle(subject, 'suggestion', element)
      return
    }
    const target = {
      x: photo.left + (photo.width * nextSpot.x) / 100,
      y: photo.top + (photo.height * nextSpot.y) / 100,
    }
    stamp(subject, element, target, nextSpot, via)
  }

  // Mode automatique de l'IA (ticket n°43) : la carte devinée se joue toute seule, une fois
  // par photo, juste après la donne, si rien n'a encore été posé.
  const latest = useRef({ play, cards, chosenIds })
  latest.current = { play, cards, chosenIds }
  const autoPlayed = useRef<string | null>(null)
  const autoId = autoPlay?.id
  const autoKey = autoPlay?.key
  useEffect(() => {
    if (!autoId || !autoKey || autoPlayed.current === autoKey) return
    const timer = window.setTimeout(() => {
      const { play: playNow, cards: cardsNow, chosenIds: chosenNow } = latest.current
      const subject = cardsNow.find((card) => card.id === autoId)
      const element = elements.current.get(autoId)
      if (!subject || !element || chosenNow.size > 0) return
      autoPlayed.current = autoKey
      playNow(subject, element, 'ai')
    }, AUTO_PLAY_DELAY)
    return () => window.clearTimeout(timer)
  }, [autoId, autoKey])

  const down = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (busy.current.has(subject.id)) return
    capturePointer(event)
    drag.current = {
      id: subject.id,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      samples: [{ x: event.clientX, y: event.clientY, t: performance.now() }],
    }
    // La carte se soulève et se redresse sous le doigt.
    const pose = restingPose(subject.id)
    gsap.to(event.currentTarget, {
      y: pose.y - 18,
      scale: 1.06,
      rotation: 0,
      duration: seconds(0.16),
      ease: 'power2.out',
    })
  }

  const move = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.id !== subject.id) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.moved && Math.hypot(dx, dy) > TAP_DISTANCE) current.moved = true
    current.samples = [
      ...current.samples,
      { x: event.clientX, y: event.clientY, t: performance.now() },
    ].slice(-8)
    if (current.moved) {
      const pose = restingPose(subject.id)
      // La carte suit le doigt et s'incline un peu dans le sens du mouvement.
      gsap.set(event.currentTarget, { x: pose.x + dx, y: pose.y - 18 + dy, rotation: dx * 0.08, scale: 1.08 })
    }
  }

  const up = (subject: SubjectOption) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    drag.current = null
    const element = event.currentTarget
    if (!current || current.id !== subject.id) return
    if (!current.moved) {
      // Un simple toucher : le « clic » qui suit s'en occupe (et le clavier aussi).
      gsap.to(element, { ...restingPose(subject.id), scale: 1, duration: seconds(0.25), ease: 'back.out(2)' })
      return
    }
    // Une carte tirée puis lâchée revient toujours dans la main ; le « clic » qui suit ne compte pas.
    busy.current.add(subject.id)
    gsap.to(element, {
      ...restingPose(subject.id),
      scale: 1,
      duration: seconds(0.6),
      ease: 'elastic.out(1, 0.55)',
      onComplete: () => {
        busy.current.delete(subject.id)
      },
    })
    const release = { x: event.clientX, y: event.clientY }
    const photo = photoBox()
    if (!photo || chosenIds.has(subject.id)) return
    const onPhoto =
      release.x >= photo.left &&
      release.x <= photo.right &&
      release.y >= photo.top &&
      release.y <= photo.bottom
    if (onPhoto) {
      // Lâchée sur la photo : l'étiquette se colle exactement là.
      const at = toPercent(release, photo)
      onLaunch(subject, 'suggestion', at)
      launchToken(subject, release, release, () => onLand(subject, 'suggestion', at))
      return
    }
    const velocity = velocityOf(current.samples)
    if (!isThrow(current.startY - release.y, velocity)) return
    const at = landing(release, velocity, photo)
    onLaunch(subject, 'suggestion', at)
    launchToken(
      subject,
      release,
      { x: photo.left + (photo.width * at.x) / 100, y: photo.top + (photo.height * at.y) / 100 },
      () => onToggle(subject, 'suggestion', null, at),
    )
  }

  return (
    // Les gestes sur les cartes ne doivent jamais faire glisser la photo.
    <div
      ref={container}
      className={['hand', floating && 'floating', grid && 'grid', calling && 'calling']
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--card-w': `${size.width}px`,
          '--card-h': `${size.height}px`,
          '--hand-h': grid ? `${gridRows(cards.length) * (size.height + GRID_GAP) - GRID_GAP}px` : undefined,
        } as CSSProperties
      }
      onPointerDown={(event) => event.stopPropagation()}
    >
      {cards.map((subject, rank) => {
        const chosen = chosenIds.has(subject.id)
        const shiny = subject.id === shinyId
        // Le milieu passe devant ; sur les côtés, le nom s'écrit vers le bord qui reste visible.
        const offset = grid ? 0 : slotOf(rank, cards.length) - (cards.length - 1) / 2
        const side = offset < -0.25 ? 'left' : offset > 0.25 ? 'right' : 'middle'
        return (
          <button
            key={subject.id}
            ref={(element) => {
              if (element) elements.current.set(subject.id, element)
              else elements.current.delete(subject.id)
            }}
            type="button"
            data-id={subject.id}
            className={[
              'hand-card',
              chosen && 'chosen',
              shiny && 'shiny',
              isLightColor(subject.color ?? '') && 'light',
              side,
            ]
              .filter(Boolean)
              .join(' ')}
            style={
              {
                '--card-color': subject.color ?? '#8D99AE',
                zIndex: 10 - Math.round(Math.abs(offset) * 2),
              } as CSSProperties
            }
            aria-pressed={chosen}
            aria-label={shiny ? `${subject.label} (deviné par l'IA)` : subject.label}
            onPointerDown={down(subject)}
            onPointerMove={move(subject)}
            onPointerUp={up(subject)}
            onPointerCancel={(event) => {
              drag.current = null
              gsap.to(event.currentTarget, { ...restingPose(subject.id), scale: 1, duration: seconds(0.3) })
            }}
            onClick={(event) => play(subject, event.currentTarget)}
          >
            <CardFace
              label={subject.label}
              emoji={subject.emoji}
              count={counts && (counts[subject.id] ?? 0)}
            />
            {shiny && (
              <>
                <span className="hand-foil" aria-hidden="true" />
                <span className="hand-sparkle" aria-hidden="true">
                  <Emoji char="✨" />
                </span>
              </>
            )}
            {grid && rank < 9 && (
              <span className="hand-key" aria-hidden="true">
                {rank + 1}
              </span>
            )}
            {chosen && (
              <span className="hand-check" aria-hidden="true">
                ✓
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
