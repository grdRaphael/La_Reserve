import type PhotoSwipe from 'photoswipe'
import {
  dragFlight,
  FingerSpeed,
  type Flight,
  flightAt,
  flightFrames,
  flightOnTile,
  framesDuration,
  type Point,
  STILL,
  shouldClose,
  springAt,
  stiffness,
  swipeStep,
  tileCut,
} from '../../lib/photoFlight'
import { reducedMotion } from './motion'

type SpringProps = Parameters<PhotoSwipe['animations']['startSpring']>[0]
type PswpAnimation = PhotoSwipe['animations']['activeAnimations'][number]

const OPENING = stiffness(0.4)
const CLOSING = stiffness(0.36)
const PAGING = stiffness(0.34)
/** Le doigt doit bouger d'autant avant qu'on sache s'il tire la photo ou en change. */
const HESITATION = 8

export type ViewerMotion = {
  /** Fermer en fondu, quand la photo ne retourne pas dans sa miniature (écartée, dossier ouvert). */
  fadeAway: () => void
  /** Fermer tout de suite, sans mouvement (une autre photo s'ouvre déjà). */
  finish: () => void
}

/**
 * Les mouvements de l'app Photos, par-dessus PhotoSwipe (qui garde le pincement, le zoom et la
 * file de photos) :
 * - la photo grandit depuis sa miniature carrée et y retourne, sans rectangle qui se superpose ;
 * - tirée vers le bas, elle rétrécit sous le doigt et le fond s'éclaircit ;
 * - on peut la rattraper pendant qu'elle s'ouvre ou se ferme ;
 * - les animations sont confiées au téléphone (Web Animations) : une image qui se charge au même
 *   moment ne les fait plus sauter.
 */
export function attachMotion(
  pswp: PhotoSwipe,
  {
    tileFor,
    onTarget,
  }: {
    tileFor: (index: number) => HTMLElement | null
    /** La photo vers laquelle on va, dès que le doigt se lève. */
    onTarget: (index: number) => void
  },
): ViewerMotion {
  const closeNow = pswp.close.bind(pswp)
  const finger = new FingerSpeed()
  let down: (Point & { id: number }) | null = null
  let hiddenTile: HTMLElement | null = null
  let finished = false

  let flying: {
    from: Flight
    to: Flight
    speed: Flight
    omega: number
    goal: 'open' | 'closed'
    animations: Animation[]
    done: () => void
  } | null = null
  /** La photo tenue par le doigt. */
  let held: {
    start: Flight
    grab: Point
    pull: number
    id: number
    moved: boolean
    goal: 'open' | 'closed'
    now: Flight
  } | null = null

  const ratioOf = () => {
    const slide = pswp.currSlide
    return slide && slide.height > 0 ? slide.width / slide.height : 1.5
  }

  const hideTile = (tile: HTMLElement | null) => {
    if (hiddenTile === tile) return
    if (hiddenTile) hiddenTile.style.visibility = ''
    hiddenTile = tile
    if (tile) tile.style.visibility = 'hidden'
  }

  /** La photo au repos, plein écran. */
  const restFlight = (): Flight => {
    const slide = pswp.currSlide
    if (!slide) return STILL
    const width = slide.width * slide.zoomLevels.initial
    const { x, y } = slide.bounds.center
    return {
      cx: x + width / 2,
      cy: y + width / ratioOf() / 2,
      width,
      crop: 0,
      shade: 1,
    }
  }

  /** Là où PhotoSwipe a mis la photo (zoomée, pincée). */
  const shownFlight = (): Flight => {
    const slide = pswp.currSlide
    if (!slide) return STILL
    const width = slide.width * slide.currZoomLevel
    return {
      cx: slide.pan.x + width / 2,
      cy: slide.pan.y + width / ratioOf() / 2,
      width,
      crop: 0,
      shade: pswp.bgOpacity,
    }
  }

  const styleOf = (flight: Flight, cut: Point) => {
    const slide = pswp.currSlide
    const ratio = ratioOf()
    const width = slide ? slide.width * (slide.currentResolution || slide.zoomLevels.initial) : 1
    const height = width / ratio
    const left = width * cut.x * flight.crop
    const top = height * cut.y * flight.crop
    const right = width - left
    const bottom = height - top
    return {
      transform: `translate3d(${flight.cx - flight.width / 2}px, ${flight.cy - flight.width / ratio / 2}px, 0) scale(${flight.width / width})`,
      clipPath: `polygon(${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px)`,
    }
  }

  let cut: Point = { x: 0, y: 0 }
  const put = (flight: Flight) => {
    const container = pswp.currSlide?.container
    if (!container) return
    const style = styleOf(flight, cut)
    container.style.transform = style.transform
    container.style.clipPath = flight.crop > 0 ? style.clipPath : ''
    pswp.applyBgOpacity(flight.shade)
  }

  const fly = (
    from: Flight,
    to: Flight,
    speed: Flight,
    goal: 'open' | 'closed',
    done: () => void = () => undefined,
  ) => {
    const container = pswp.currSlide?.container
    const bg = pswp.bg
    if (!container || !bg) return done()
    const omega = goal === 'open' ? OPENING : CLOSING
    const frames = flightFrames(from, to, speed, omega)
    const timing = { duration: framesDuration(frames.length) }
    const styles = frames.map((frame) => styleOf(frame, cut))
    // L'arrivée est posée tout de suite ; l'animation la recouvre jusqu'à la fin.
    put(to)
    const move = container.animate(
      styles.map(({ transform }) => ({ transform })),
      timing,
    )
    const animations = [move, bg.animate({ opacity: frames.map((frame) => frame.shade) }, timing)]
    if (from.crop > 0 || to.crop > 0)
      animations.push(
        container.animate(
          styles.map(({ clipPath }) => ({ clipPath })),
          timing,
        ),
      )
    const flight = { from, to, speed, omega, goal, animations, done }
    flying = flight
    move.onfinish = () => {
      if (flying !== flight) return
      flying = null
      done()
    }
  }

  /** Arrête le vol là où on le voit. */
  const catchFlight = (): { value: Flight; speed: Flight; goal: 'open' | 'closed' } | null => {
    if (!flying) return null
    const { from, to, speed, omega, goal, animations } = flying
    const t = Number(animations[0]?.currentTime ?? 0) / 1000
    const at = flightAt(from, to, speed, omega, t)
    flying = null
    for (const animation of animations) animation.cancel()
    put(at.value)
    return { ...at, goal }
  }

  const finish = () => {
    if (finished) return
    finished = true
    flying = null
    hideTile(null)
    pswp.options.showHideAnimationType = 'none'
    closeNow()
  }

  const isVisible = (tile: HTMLElement | null): tile is HTMLElement => {
    if (!tile?.isConnected) return false
    const box = tile.getBoundingClientRect()
    return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight
  }

  const fadeAway = () => {
    if (finished || !pswp.element) return
    const from = held?.now ?? catchFlight()?.value ?? shownFlight()
    held = null
    flying = null
    pswp.element.classList.add('is-leaving')
    hideTile(null)
    const timing = { duration: 200, easing: 'ease-out', fill: 'forwards' } as const
    if (!reducedMotion() && pswp.currSlide) {
      const small = styleOf({ ...from, width: from.width * 0.9 }, cut)
      pswp.currSlide.container.animate({ transform: small.transform }, timing)
    }
    pswp.element.animate({ opacity: 0 }, timing).onfinish = finish
  }

  const close = (speed: Flight = STILL) => {
    if (finished || flying?.goal === 'closed' || !pswp.element) return
    const tile = tileFor(pswp.currIndex)
    if (reducedMotion() || pswp.mainScroll.isShifted() || !isVisible(tile)) return fadeAway()
    const from = held?.now ?? catchFlight()?.value ?? shownFlight()
    held = null
    const box = tile.getBoundingClientRect()
    cut = tileCut(box, ratioOf())
    hideTile(tile)
    pswp.element.classList.add('is-leaving')
    fly(from, flightOnTile(box, ratioOf()), speed, 'closed', finish)
  }

  const settle = (from: Flight, speed: Flight) => {
    pswp.element?.classList.remove('is-leaving')
    fly(from, restFlight(), speed, 'open')
  }

  // ── Ouverture ──
  pswp.on('openingAnimationEnd', () => {
    const tile = tileFor(pswp.currIndex)
    if (reducedMotion() || !isVisible(tile)) {
      pswp.element?.animate({ opacity: [0, 1] }, { duration: 180 })
      return
    }
    const box = tile.getBoundingClientRect()
    cut = tileCut(box, ratioOf())
    hideTile(tile)
    fly(flightOnTile(box, ratioOf()), restFlight(), STILL, 'open')
  })
  pswp.on('change', () => {
    // Le trou dans la grille suit la photo regardée.
    if (hiddenTile) hideTile(tileFor(pswp.currIndex))
  })
  pswp.on('destroy', () => hideTile(null))

  // ── Doigts ──
  pswp.on('pointerDown', (event) => {
    const { clientX: x, clientY: y, pointerId: id, timeStamp } = event.originalEvent
    if (held) {
      event.preventDefault()
      return
    }
    finger.start(x, y, timeStamp)
    down = { x, y, id }
    const caught = catchFlight()
    if (!caught) return
    pswp.element?.classList.add('is-leaving')
    held = {
      start: caught.value,
      now: caught.value,
      grab: { x, y },
      pull: caught.value.cy - restFlight().cy,
      id,
      moved: false,
      goal: caught.goal,
    }
  })

  pswp.on('pointerMove', (event) => {
    const { clientX: x, clientY: y, pointerId: id, timeStamp } = event.originalEvent
    if (!down || id !== down.id) {
      if (held) event.preventDefault()
      return
    }
    finger.add(x, y, timeStamp)
    if (!held) {
      const { gestures, currSlide, mainScroll } = pswp
      if (gestures.isDragging || gestures.isZooming || gestures.isMultitouch) return
      if (!currSlide || mainScroll.isShifted()) return
      if (currSlide.currZoomLevel > currSlide.zoomLevels.initial * 1.01) return
      const dx = Math.abs(x - down.x)
      const dy = Math.abs(y - down.y)
      if (dy < HESITATION || dy <= dx) return
      const start = shownFlight()
      held = { start, now: start, grab: { x, y }, pull: 0, id, moved: true, goal: 'open' }
      pswp.element?.classList.add('is-leaving')
      hideTile(tileFor(pswp.currIndex))
    }
    event.preventDefault()
    if (Math.hypot(x - held.grab.x, y - held.grab.y) > 4) held.moved = true
    held.now = dragFlight(held.start, held.grab, { x, y }, held.pull, window.innerHeight)
    put(held.now)
  })

  pswp.on('pointerUp', (event) => {
    const { clientY: y, pointerId: id, timeStamp, type } = event.originalEvent
    if (!held) return
    event.preventDefault()
    if (id !== held.id) return
    const { now, grab, pull, moved, goal } = held
    const speed = finger.read(timeStamp)
    const thrown = { ...STILL, cx: speed.x, cy: speed.y }
    const leave = moved ? shouldClose(pull + y - grab.y, speed.y) : goal === 'closed'
    down = null
    if (leave && !type.endsWith('cancel')) return close(thrown)
    held = null
    settle(now, thrown)
  })

  // ── D'une photo à l'autre ──
  const { drag } = pswp.gestures
  const endDrag = drag.end.bind(drag)
  let release = 0
  drag.end = () => {
    const { currSlide, gestures, viewportSize } = pswp
    release = 0
    if (mainScroll.isShifted()) {
      release = finger.read(performance.now()).x
      const step = swipeStep(mainScroll.x - mainScroll.getCurrSlideX(), release, viewportSize.x)
      // Notre décision, pas celle de PhotoSwipe, qui demande un geste très vif.
      if (currSlide?.isPannable()) gestures.velocity.x = -step
      else {
        animations.stopAll()
        mainScroll.moveIndexBy(step, true, 0)
        return
      }
    }
    endDrag()
  }

  // Deux coups de doigt rapprochés : la photo qui sort doit rester là jusqu'au bord de l'écran.
  // PhotoSwipe la retirait aussitôt, et laissait un trou noir.
  const { mainScroll } = pswp
  const updateSlides = mainScroll.updateCurrItem.bind(mainScroll)
  let late = false
  const catchUp = (x: number) => {
    if (!late || Math.abs(x - mainScroll.getCurrSlideX()) > hiddenAt(pswp)) return
    late = false
    updateSlides()
  }
  mainScroll.updateCurrItem = () => {
    late = true
    catchUp(mainScroll.x)
  }
  pswp.on('moveMainScroll', ({ x }) => catchUp(x))
  pswp.on('destroy', () => {
    late = false
  })

  const { animations } = pswp
  const startSpring = animations.startSpring.bind(animations)
  animations.startSpring = (props: SpringProps) => {
    if (!props.isMainScroll || !pswp.container || reducedMotion()) return startSpring(props)
    onTarget(pswp.potentialIndex)
    const glide = slide(pswp, props, release, catchUp)
    release = 0
    if (glide) animations.activeAnimations.push(glide)
  }

  pswp.close = () => close()
  return { fadeAway, finish }
}

/** À cette distance de la photo visée, l'avant-dernière vient de quitter l'écran (marge comprise). */
function hiddenAt(pswp: PhotoSwipe): number {
  const { slideWidth } = pswp.mainScroll
  return slideWidth + (slideWidth - pswp.viewportSize.x) * 0.9
}

/** Le glissement d'une photo à l'autre, confié au téléphone et rattrapable à tout moment. */
function slide(
  pswp: PhotoSwipe,
  props: SpringProps,
  release: number,
  onWay: (x: number) => void,
): PswpAnimation | null {
  const { start, end, onUpdate, onComplete } = props
  const { container, animations } = pswp
  if (!container || Math.abs(start - end) < 0.5) {
    onUpdate(end)
    onComplete?.()
    return null
  }
  // Pas plus vite que ce que le ressort peut freiner : la photo suivante ne dépasse jamais.
  const limit = PAGING * Math.abs(end - start)
  const speed = Math.min(limit, Math.max(-limit, release))
  const frames: string[] = []
  for (let t = 0; t < 1; t += 1 / 60) {
    const { value } = springAt(start, end, speed, PAGING, t)
    if (t > 0 && Math.abs(value - end) < 0.4) break
    frames.push(`translate3d(${value}px, 0, 0)`)
  }
  frames.push(`translate3d(${end}px, 0, 0)`)
  const motion = container.animate({ transform: frames }, { duration: framesDuration(frames.length) })
  container.style.transform = `translate3d(${end}px, 0, 0)`
  let over = false
  // Plus d'une photo à parcourir : à chaque image, on regarde si la première est sortie de l'écran.
  const width = hiddenAt(pswp)
  const watch = () => {
    if (over) return
    const x = springAt(start, end, speed, PAGING, Number(motion.currentTime ?? 0) / 1000).value
    if (Math.abs(x - end) > width) requestAnimationFrame(watch)
    else onWay(x)
  }
  if (Math.abs(start - end) > width) requestAnimationFrame(watch)
  const glide = {
    props,
    onFinish: () => animations.stop(glide),
    destroy: () => {
      if (over) return
      over = true
      const t = Number(motion.currentTime ?? 0) / 1000
      motion.cancel()
      onUpdate(springAt(start, end, speed, PAGING, t).value)
    },
  } as unknown as PswpAnimation
  motion.onfinish = () => {
    if (over) return
    over = true
    onUpdate(end)
    onComplete?.()
    animations.stop(glide)
  }
  return glide
}
