import {
  type CSSProperties,
  lazy,
  type PointerEvent as ReactPointerEvent,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { LibraryPhoto, Milestone, PhotoCard, TagDto } from '../../shared/api'
import { ASPECT_TOOLS, FOCUS_SHARPNESS, FOCUS_TOOL, stopIndex } from '../../shared/aspects'
import { CATEGORIES } from '../../shared/catalog'
import { aiFor, requestAi, useAiStore } from '../lib/aiStore'
import { type Ambient, ambientCss, ambientEdgeCss, ambientOf, DEFAULT_AMBIENT } from '../lib/ambient'
import { createTag, fetchSomeBurst, recyclePhotos } from '../lib/api'
import { type BurstMark, burstMarks } from '../lib/burstMarks'
import { DisplayMetrics, type DisplayStats } from '../lib/displayMetrics'
import { DragHaptics } from '../lib/dragHaptics'
import { REFUGE_LILAC, useExperiment } from '../lib/experiments'
import { burstFrom, mixedColors, spring } from '../lib/fireworks'
import type { HistoryEntry } from '../lib/history'
import { takePendingReopen } from '../lib/library'
import { heartHeight, LoveHold } from '../lib/loveHold'
import { rankQuickTags } from '../lib/quickTags'
import { isActive, isFinished } from '../lib/session'
import { SHORTCUT_STRIP, sortCommand } from '../lib/shortcuts'
import {
  type ChosenSubject,
  categoryOf,
  type Draft,
  decide,
  gesturesForDraft,
  isTagged,
  LOVE_LEVELS,
  newDraft,
  nextCheer,
  rejectGestures,
  setAspect,
  toggleQuickTag,
  toggleSubject,
  type Verdict,
} from '../lib/sortFlow'
import { onServerResponse, outbox, record } from '../lib/sortSession'
import { vibrate } from '../lib/sound'
import { type SubjectOption, suggestSubjects } from '../lib/subjectSuggestions'
import {
  capturePointer,
  decides,
  type Flight,
  flightIntoHeart,
  flightOf,
  inLoveZone,
  notched,
  type Reach,
  reachFrom,
  readSwipe,
  SWIPE_LOOK,
  type SwipeAction,
  TAP_DISTANCE,
} from '../lib/swipe'
import { DEFAULT_SPOTS, freeSpot, type Point, velocityOf } from '../lib/throw'
import { useAiMode } from '../lib/useAiMode'
import { useBubbleSize } from '../lib/useBubbleSize'
import { useDesktop } from '../lib/useDesktop'
import { useHistory } from '../lib/useHistory'
import { useHoldTime } from '../lib/useHoldTime'
import { useLoveGesture } from '../lib/useLoveGesture'
import { usePageColor, useTopColor } from '../lib/usePageColor'
import { usePhotoQueue } from '../lib/usePhotoQueue'
import { usePhotoTools } from '../lib/usePhotoTools'
import { useSortSession } from '../lib/useSortSession'
import { useSubjects } from '../lib/useSubjects'
import { useWheelConfig } from '../lib/useWheelConfig'
import { useWheelStyle } from '../lib/useWheelStyle'
import {
  type FanSide,
  fanItems,
  fanLayout,
  fanSide,
  fitAnchor,
  fitItem,
  type Offset,
  opensSubWheel,
  type WheelItem,
  type WheelSource,
  wheelTrail,
} from '../lib/wheel'
import { caseKey } from '../lib/wheelEdit'
import { ringLayout, type WheelStyleId } from '../lib/wheelStyles'
import { Emoji } from '../ui/Emoji'
import { type FlaskHandle, FullHeart, LoveFlask } from '../ui/LoveFlask'
import { VersionTag } from '../ui/VersionTag'
import { GalleryScreen } from './gallery/GalleryScreen'
import { GearIcon } from './settings/SettingsIcons'
import { SettingsPage, type SettingsTarget } from './settings/SettingsPage'
import { ArcWheel } from './sort/ArcWheel'
import { type BurstPicks, BurstSheet } from './sort/BurstSheet'
import { Celebration } from './sort/Celebration'
import { DevMenu, type TestBurstChoice } from './sort/DevMenu'
import { Fan } from './sort/Fan'
import { cardsInHand, HAND_SIZE, Hand } from './sort/Hand'
import { ChevronRightIcon, CloseIcon, ExpandIcon, GalleryIcon, UndoIcon } from './sort/Icons'
import { KeysHelp } from './sort/KeysHelp'
import { Loupe } from './sort/Loupe'
import { AspectChips, type DialControl, PhotoDial } from './sort/PhotoDial'
import { PhotoTags } from './sort/PhotoTags'
import { PileSheet } from './sort/PileSheet'
import { flyBack } from './sort/photoReturn'
import { SessionEnd, SessionStart } from './sort/SessionDialogs'
import { type Sticker, Stickers } from './sort/Stickers'
import { SubjectSearch } from './sort/SubjectSearch'
import { Tutorial, tutorialDone } from './sort/Tutorial'
import { UsageTiles } from './sort/UsageTiles'
import { WheelEdit } from './sort/WheelEdit'
import { type WowChoice, WowPicker } from './sort/WowPicker'
import { ZoomView } from './sort/ZoomView'
import { freeName } from './wheel/BubbleEditor'
import { type BubbleFields, BubbleSheet } from './wheel/BubbleSheet'

/** Avec la bibliothèque de toasts : chargé à part, pour ne pas retarder le tri. */
const UntaggedToast = lazy(() => import('./sort/UntaggedToast'))

const showMetrics = new URLSearchParams(window.location.search).has('mesures')

type Feedback = { key: number; emoji: string; text: string; color: string }

/** Appui long sur la photo : au bout de ce délai sans bouger, la loupe apparaît. */
const LONG_PRESS_MS = 380
/** Combo : photos enchaînées à moins de ce délai l'une de l'autre (idée de Candy Crush). */
const COMBO_GAP_MS = 12_000

/**
 * L'éventail ouvert (retour du 04/12) : un simple toucher sur la photo l'ouvre, là où on a
 * touché, et on choisit au toucher. `path` = le niveau (catégorie, famille), `at` = où
 * coller le sujet sur la photo (là où on a touché, sur l'animal).
 */
type WheelState = {
  path: string[]
  page: number
  /** Le point touché (départ de l'éventail), en px dans la zone de la photo. */
  thumb: Offset
  side: FanSide
  /** Taille de la zone, pour garder l'éventail visible. */
  box: { left: number; top: number; width: number; height: number }
  at: Offset | null
  /** Heure d'ouverture : le « clic » qui suit le toucher ne doit pas la refermer aussitôt. */
  openedAt: number
}

/** Les cases, leur place et le point de départ de l'éventail, au niveau actuel. */
function fanGeometry(wheel: WheelState, source: WheelSource, style: WheelStyleId, wantedItem: number) {
  const items = fanItems(source, wheel.path, wheel.page)
  const place = (item: number) =>
    style === 'ring' ? ringLayout(items.length, item) : fanLayout(items.length, wheel.side, item)
  const itemSize = fitItem(wantedItem, place, wheel.box)
  const positions = place(itemSize)
  const inBox = fitAnchor(wheel.thumb, positions, wheel.box, itemSize)
  // La roue s'ouvre par-dessus toute la page : sa place se compte depuis le coin de l'écran.
  const anchor = { x: wheel.box.left + inBox.x, y: wheel.box.top + inBox.y }
  return { items, positions, anchor, itemSize }
}

/** Le niveau suivant (ou précédent) après une case « catégorie », « famille », « Plus » ou « Retour ». */
function stepInto(wheel: WheelState, item: WheelItem): WheelState {
  if (item.kind === 'back') return { ...wheel, path: wheel.path.slice(0, -1), page: 0 }
  if (item.kind === 'more') return { ...wheel, page: item.page }
  if ('id' in item) return { ...wheel, path: [...wheel.path, item.id], page: 0 }
  return wheel
}

type Gesture = {
  x: number
  y: number
  startedAt: number
  mode: 'pending' | 'swipe' | 'loupe'
  timer: ReturnType<typeof setTimeout> | null
  /** Les derniers points du doigt, pour sa vitesse au lâcher. */
  samples: { x: number; y: number; t: number }[]
  /** Les distances de « garder » et « Waouh », selon l'écran et l'endroit où le doigt s'est posé. */
  reach: Reach
  /** Où la photo est dessinée : elle accroche au cran, le doigt non. */
  shown: Point
  /** Le glissement au dernier mouvement (px) : ce qui bouscule le liquide du cœur. */
  pulled: number
  /** « Waouh » vers le haut : la photo est assez montée. */
  reached: boolean
  /** Le cœur de « Waouh » : il se remplit tant que le doigt reste dans la zone. */
  hold: LoveHold
  /** Quand il sera plein, la photo part dans « Waouh » sans attendre le lâcher. */
  holdTimer: ReturnType<typeof setTimeout> | null
}

/** « Waouh » vers le haut : le cœur se remplit d'un coup, dès que la photo est assez montée (ms). */
const LIFT_FILL_MS = 240
/** Le grand cœur qui avale la photo, le temps de le voir (ms). */
const WOW_MS = 1100

/** Au clavier : passe à la case suivante (ou précédente) de l'éventail ouvert ; 0 = la première. */
function moveWheelFocus(step: number) {
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '.fan-layer button:not(.fan-backdrop):not([tabindex="-1"]), .arc-layer .sr-only button',
    ),
  ]
  if (buttons.length === 0) return
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next = step === 0 || at < 0 ? 0 : (at + step + buttons.length) % buttons.length
  buttons[next]?.focus()
}

/**
 * Écran de tri (ticket n°30, deuxième temps de la refonte). Tout se passe sur un seul
 * écran : on pose les sujets avec les cartes de la main (ou un appui long sur la photo),
 * puis on décide d'un glissement ou d'un bouton :
 *
 * ← écarter · → garder · ↑ Waouh, puis Insta ou Expo · ↓ plus tard. Ou, selon le réglage du
 * « Waouh » : → et tenir pour Waouh, ↑ pour les usages.
 *
 * Rien n'est enregistré avant la décision ; tout part alors dans la boîte d'envoi, même
 * sans réseau. Les photos arrivent dans l'ordre tiré au hasard à l'import (ticket n°16).
 */
export function SortScreen({
  onClose,
  onOpen,
}: {
  onClose: () => void
  onOpen: (target: SettingsTarget) => void
}) {
  const [showSettings, setShowSettings] = useState(false)
  const { queue, state } = usePhotoQueue()
  const sync = useSyncExternalStore(outbox.subscribe, outbox.getState)
  const {
    subjects,
    counts,
    recent,
    remember,
    subjectsOfBurst,
    addSubject,
    quickTags,
    recentQuick,
    rememberQuick,
    addQuickTag,
    removeTag,
    refresh,
    tokens,
    applyServer,
    counted,
  } = useSubjects()
  /** La roue réglée dans « Ma roue » (demande du 05/12). */
  const { config: wheelConfig } = useWheelConfig()
  /** Paliers franchis à fêter, l'un après l'autre (ticket n°28). */
  const [celebrations, setCelebrations] = useState<Milestone[]>([])
  /** Dernier sujet trié : sa jauge « 7/10 » reste affichée (ticket n°28). */

  useEffect(
    () =>
      onServerResponse((response) => {
        applyServer(response)
        if (response.milestones.length > 0) setCelebrations((queued) => [...queued, ...response.milestones])
      }),
    [applyServer],
  )
  const [metrics] = useState(() => new DisplayMetrics())
  const [stats, setStats] = useState<DisplayStats | null>(null)
  const pending = useRef<{ id: string; startedAt: number; wasReady: boolean } | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const screen = useRef<HTMLElement>(null)
  /** Les outils de la règle photo (choisis dans « Ma roue › Photo ») et celui affiché. */
  const photoTools = usePhotoTools()
  const dialTools = ASPECT_TOOLS.filter((tool) => photoTools.tools.includes(tool.id))
  const [toolIndex, setToolIndex] = useState(0)
  /** Les photos de la rafale, en grille et en comparaison (ticket n°34). */
  const [burstOpen, setBurstOpen] = useState(false)
  /** La meilleure photo choisie dans sa rafale : les autres partiront avec sa décision. */
  const [burstPick, setBurstPick] = useState<{ keepId: string; others: string[]; picks: BurstPicks } | null>(
    null,
  )
  const dialControl = useRef<DialControl | null>(null)
  /** La fenêtre des raccourcis clavier (touche « ? », ticket n°31). */
  const [showKeys, setShowKeys] = useState(false)
  const desktop = useDesktop()
  const aspectTool = dialTools[toolIndex % Math.max(1, dialTools.length)] ?? FOCUS_TOOL
  /** Tutoriel de la première ouverture, à la place de la ligne d'aide (retour du 07/12). */
  const [showTutorial, setShowTutorial] = useState(() => !tutorialDone())
  const [zooming, setZooming] = useState(false)
  /** Loupe (appui long) : position du doigt à l'écran, ou rien. */
  const [loupe, setLoupe] = useState<{ x: number; y: number } | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  /** Le tas ouvert (écartées ou gardées), pour revoir ou annuler les photos de la partie. */
  const [pileSheet, setPileSheet] = useState<'kept' | 'rejected' | null>(null)
  const [searching, setSearching] = useState(false)
  /** « Nouvelle » étiquette demandée depuis la roue. */
  const [creatingTag, setCreatingTag] = useState(false)
  /**
   * Appui long sur une bulle (retour du 07/12) : la roue se modifie sur place. `grabbed` : la
   * bulle que le doigt de l'appui long tient encore.
   */
  const [edit, setEdit] = useState<{ grabbed: string | null } | null>(null)
  /** La photo qui vient d'être gardée sans tag, avec ce qui était déjà réglé dessus. */
  const [untagged, setUntagged] = useState<{ photo: PhotoCard; draft: Draft } | null>(null)
  /** Photo rappelée pour être taguée : les cartes se font remarquer. */
  const [calling, setCalling] = useState<string | null>(null)
  /** « Taguer » : la photo en vol, de la bulle jusqu'au paquet. */
  const [returning, setReturning] = useState<{ photo: PhotoCard; from: DOMRect } | null>(null)
  /** « Waouh » vers le haut : la photo dont on choisit la suite (Insta, Expo…). */
  const [picking, setPicking] = useState<PhotoCard | null>(null)
  /** Les étiquettes en vol : touchées, pas encore collées. */
  const launched = useRef<{ photoId: string; subject: ChosenSubject }[]>([])
  /** Glissement en cours : décalage de la photo, en pixels. */
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  /** Pendant un glissement : les distances, si on tient la photo dans la zone, et où montrer le cœur. */
  const [aim, setAim] = useState<{ reach: Reach; holding: boolean; heartY?: number } | null>(null)
  const flask = useRef<FlaskHandle>(null)
  const holdTime = useHoldTime()
  /** Le geste du « Waouh » choisi dans les réglages : vers le haut, ou à droite en maintenant. */
  const loveUp = useLoveGesture() === 'up'
  /** « Waouh » validé : le cœur plein avale la photo, à cet endroit de l'écran de tri. */
  const [wow, setWow] = useState<(Point & { home: number; key: number }) | null>(null)
  const [haptics] = useState(() => new DragHaptics())
  /** L'envol de la photo décidée, jusqu'à la suivante. */
  const [flight, setFlight] = useState<Flight | null>(null)
  /** Rangée des sujets de l'appui long : position et bulle sous le doigt. */
  const [wheel, setWheel] = useState<WheelState | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const flying = useRef(false)
  const [combo, setCombo] = useState({ count: 0, at: 0, key: 0 })
  const [later, setLater] = useState(0)
  const { history, add: addToHistory, remove: removeFromHistory } = useHistory()

  const current = state.current
  const upcoming = state.next

  /** Suggestions IA (ticket n°43) : la photo à l'écran et la suivante passent à l'analyse. */
  const aiMode = useAiMode()
  const { quota: aiPaused } = useAiStore()
  useEffect(() => {
    if (aiMode !== 'off') void requestAi([current, upcoming])
  }, [aiMode, current, upcoming])

  /** Offre gratuite du jour épuisée et photo pas encore analysée : on prévient, une fois par jour. */
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!aiPaused || aiMode === 'off' || !current || aiFor(current)) return
    if (readAiNoticeSeen() === aiPaused.resetsAt) return
    writeAiNoticeSeen(aiPaused.resetsAt)
    const time = new Date(aiPaused.resetsAt).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    })
    setAiNotice(
      `L’IA a utilisé son offre gratuite du jour : elle reprend à ${time}. En attendant, on trie à la main.`,
    )
  }, [aiPaused, aiMode, current])
  useEffect(() => {
    if (!aiNotice) return
    const timer = window.setTimeout(() => setAiNotice(null), 9000)
    return () => window.clearTimeout(timer)
  }, [aiNotice])

  /** Fond adaptatif (ticket n°30) : calculé d'après la vignette, celui de la suivante à l'avance. */
  const [ambient, setAmbient] = useState<Ambient>(DEFAULT_AMBIENT)
  useEffect(() => {
    if (!current) return
    let live = true
    ambientOf(current)
      .then((value) => {
        if (live) setAmbient(value)
      })
      .catch(() => {})
    if (upcoming) ambientOf(upcoming).catch(() => {})
    return () => {
      live = false
    }
  }, [current, upcoming])

  const returned = returning !== null && returning.photo.id === current?.id
  useLayoutEffect(() => {
    if (!returning || !returned) return
    const card = stage.current?.querySelector<HTMLElement>('.sort-card.on-top')
    if (!card) return
    return flyBack(returning.from, returning.photo, card, () => setReturning(null))
  }, [returning, returned])

  const refuge = useExperiment('refuge')
  usePageColor(refuge ? REFUGE_LILAC : ambientEdgeCss(ambient))
  useTopColor(refuge ? REFUGE_LILAC : ambientCss(ambient))

  // Nouvelle photo : fiche vierge, ou celle laissée en plein milieu (reprise exacte, ticket n°29).
  if (current && draft?.photoId !== current.id) {
    const saved = readSavedDraft()
    setDraft(
      saved?.draft.photoId === current.id
        ? saved.draft
        : newDraft(current.id, { width: current.width, height: current.height }),
    )
    setZooming(false)
    setOffset({ x: 0, y: 0 })
    setFlight(null)
    flying.current = false
  }

  // Chaque choix est gardé sur le téléphone tant que la photo n'est pas décidée.
  useEffect(() => {
    if (draft) saveDraft({ draft })
  }, [draft])

  const { session, lastGoal, start: startSortSession, count: countInSession, uncount } = useSortSession()
  /** Fenêtre affichée : choix d'une partie, ou bilan de fin de partie (ticket n°29). */
  const [sessionDialog, setSessionDialog] = useState<'start' | 'end' | null>(() =>
    isActive(session) ? null : 'start',
  )
  useEffect(() => {
    if (session && isFinished(session) && sessionDialog === null) setSessionDialog('end')
  }, [session, sessionDialog])

  const cheer = useCallback((emoji: string, color: string) => {
    setFeedback((previous) => ({
      key: (previous?.key ?? 0) + 1,
      emoji,
      text: nextCheer(previous?.text ?? null),
      color,
    }))
  }, [])

  /** Combo : chaque photo décidée vite après la précédente fait monter le compteur. */
  const bumpCombo = useCallback(() => {
    setCombo((previous) => {
      const now = Date.now()
      const count = now - previous.at < COMBO_GAP_MS ? previous.count + 1 : 1
      return { count, at: now, key: previous.key + 1 }
    })
  }, [])

  /**
   * Mode test (demande du 12/12) : la rafale choisie passe sur la carte, avec son bouton
   * « Comparer avec N », ou la comparaison s'ouvre aussitôt.
   */
  const showTestBurst = async ({ burstId, open }: TestBurstChoice) => {
    try {
      const { photos } = await fetchSomeBurst(burstId)
      const first = photos[0]
      if (!first || photos.length < 2) {
        setFeedback({ emoji: '📸', text: 'Plus aucune rafale à trier', color: '#8E8AA3', key: Date.now() })
        return
      }
      queue.forget(photos.map((photo) => photo.id))
      if (!photos.some((photo) => photo.id === queue.getState().current?.id)) queue.replaceCurrent(first)
      setBurstPick(null)
      if (open) setBurstOpen(true)
      else
        setFeedback({
          emoji: '📸',
          text: `Rafale de ${photos.length} photos sur la carte`,
          color: '#8E8AA3',
          key: Date.now(),
        })
    } catch {
      setFeedback({ emoji: '📡', text: 'Rafale introuvable, réessaie', color: '#8E8AA3', key: Date.now() })
    }
  }

  /** Photo suivante, en notant le temps d'affichage (avec « ?mesures »). */
  const moveOn = useCallback(() => {
    const following = queue.getState().next
    if (following) {
      pending.current = { id: following.id, startedAt: performance.now(), wasReady: queue.isReady(following) }
    }
    queue.complete()
  }, [queue])

  /**
   * Rafale (ticket n°34) : la meilleure est décidée, les photos écartées de sa rafale partent à
   * la corbeille (on peut les y restaurer, ou annuler). Renvoie celles qui sont parties.
   */
  const dropBurstMates = useCallback(
    (photo: PhotoCard | null): string[] | undefined => {
      if (!photo || burstPick?.keepId !== photo.id) return undefined
      for (const photoId of burstPick.others) record({ type: 'photo.reject', photoId })
      queue.discard(burstPick.others)
      setBurstPick(null)
      return burstPick.others
    },
    [burstPick, queue],
  )

  /** La meilleure de la rafale devient la photo à trier, avec ce qui était déjà posé. */
  /** La photo est décidée : on enregistre tout, puis on passe à la suivante. */
  const finish = useCallback(
    (finished: Draft) => {
      for (const item of gesturesForDraft(finished)) record(item)
      const photo = queue.getState().current
      const burstRejected = dropBurstMates(photo)
      remember(
        finished.subjects.map((subject) => subject.id),
        photo?.burstId ?? null,
      )
      rememberQuick(finished.quickTags.map((tag) => tag.id))
      if (photo) {
        const chosen = finished.subjects
          .map((chosenSubject) => subjects.find((subject) => subject.id === chosenSubject.id))
          .filter((subject) => subject !== undefined)
        const category = CATEGORIES.find((c) => c.id === finished.category)
        const love = LOVE_LEVELS.find((level) => level.value === finished.love)
        const sessionPhoto = {
          rejected: false,
          love: finished.love,
          subjectIds: finished.subjects.map((subject) => subject.id),
        }
        addToHistory({
          photo,
          emoji: chosen[0]?.emoji ?? category?.emoji ?? '📷',
          summary: [chosen.map((subject) => subject.label).join(', ') || category?.label, love?.label]
            .filter(Boolean)
            .join(' · '),
          at: Date.now(),
          session: sessionPhoto,
          burstRejected,
        })
        countInSession(sessionPhoto)
      }
      moveOn()
    },
    [queue, remember, rememberQuick, moveOn, subjects, addToHistory, countInSession, dropBurstMates],
  )

  /** `mates` : les autres photos d'une rafale écartée en entier, qui partent avec elle. */
  const reject = useCallback(
    (mates?: string[]) => {
      const photo = queue.getState().current
      if (!photo) return
      for (const item of rejectGestures(photo.id)) record(item)
      let burstRejected = dropBurstMates(photo)
      if (mates && mates.length > 0) {
        for (const photoId of mates) record({ type: 'photo.reject', photoId })
        queue.discard(mates)
        burstRejected = [...(burstRejected ?? []), ...mates]
      }
      const sessionPhoto = { rejected: true, love: null, subjectIds: [] }
      addToHistory({
        photo,
        emoji: '🗑️',
        summary: 'Écartée',
        at: Date.now(),
        session: sessionPhoto,
        burstRejected,
      })
      countInSession(sessionPhoto)
      moveOn()
    },
    [queue, moveOn, addToHistory, countInSession, dropBurstMates],
  )

  /**
   * Les choix faits dans une rafale (retour du 11/12) : la meilleure (ou, sans elle, la
   * première gardée) devient la photo à trier, les autres gardées passent juste après pour être
   * triées chacune (Insta, Expo…), et les écartées partiront à la corbeille avec la décision
   * sur la meilleure. Les photos sans choix restent à trier comme les autres (retour du 13/12).
   */
  /** Le repère « la meilleure / gardée » de chaque photo d'une rafale (retours du 14/12). */
  const [burstMarksById, setBurstMarksById] = useState<Record<string, BurstMark>>({})
  const clearBurstMarks = useCallback((all: PhotoCard[]) => {
    setBurstMarksById((previous) => {
      const next = { ...previous }
      for (const photo of all) delete next[photo.id]
      return next
    })
  }, [])

  const applyBurstPicks = useCallback(
    (picks: BurstPicks, all: PhotoCard[]) => {
      const shown = queue.getState().current
      const lead =
        all.find((photo) => picks[photo.id] === 'best') ?? all.find((photo) => picks[photo.id] === 'keep')
      const trashed = all.filter((photo) => picks[photo.id] === 'trash').map((photo) => photo.id)
      setBurstOpen(false)
      if (!shown) return
      const binFeedback = () =>
        setFeedback({
          emoji: '🗑️',
          text: trashed.length === 1 ? '1 photo à la corbeille' : `${trashed.length} photos à la corbeille`,
          color: '#8E8AA3',
          key: Date.now(),
        })
      if (!lead) {
        if (!all.some((photo) => photo.id === shown.id)) return
        if (trashed.includes(shown.id)) {
          // La photo affichée est écartée : elle part tout de suite, avec les autres écartées.
          setBurstPick(null)
          clearBurstMarks(all)
          reject(trashed.filter((id) => id !== shown.id))
        } else {
          // Elle reste à trier : les écartées partiront quand elle sera décidée.
          setBurstPick({ keepId: shown.id, others: trashed, picks })
          clearBurstMarks(all)
        }
        binFeedback()
        return
      }
      // Une fois la meilleure triée, restent de la rafale les gardées et les photos sans choix.
      const remaining = all.filter((photo) => photo.id !== lead.id && picks[photo.id] !== 'trash').length
      const kept = all
        .filter((photo) => photo.id !== lead.id && picks[photo.id] === 'keep')
        .map((photo) => ({ ...photo, burstSize: remaining }))
      const others = trashed.filter((id) => id !== lead.id)
      if (lead.id !== shown.id && draft) {
        setDraft({ ...draft, photoId: lead.id, width: lead.width, height: lead.height })
        queue.replaceCurrent(lead)
      }
      queue.putNext(kept)
      setBurstPick({ keepId: lead.id, others, picks })
      // Le repère sur chaque carte de la rafale : la meilleure, puis « Gardée · 2 sur 3 »…
      setBurstMarksById((previous) => {
        const next = { ...previous }
        for (const photo of all) delete next[photo.id]
        return {
          ...next,
          ...burstMarks([lead, ...kept].map((photo) => ({ id: photo.id, best: picks[photo.id] === 'best' }))),
        }
      })
      const parts = [
        kept.length === 1 ? '1 autre gardée' : kept.length > 1 ? `${kept.length} autres gardées` : '',
        others.length > 0 ? `${others.length} à la corbeille` : '',
      ].filter(Boolean)
      setFeedback({
        emoji: picks[lead.id] === 'best' ? '⭐' : '✓',
        text: `${picks[lead.id] === 'best' ? 'La meilleure' : 'Gardée'}${parts.length > 0 ? ` · ${parts.join(', ')}` : ''}`,
        color: '#F2A93B',
        key: Date.now(),
      })
    },
    [queue, draft, reject, clearBurstMarks],
  )

  /** ↓ Plus tard : rien n'est décidé, la photo reviendra après les autres. */
  const putOff = useCallback(() => {
    queue.advance()
    setLater((key) => key + 1)
  }, [queue])

  /** Confettis d’une décision. */
  const celebrateDecision = useCallback(
    (verdict: Verdict | 'reject' | 'later', decided: Draft | null) => {
      if (verdict === 'reject' || verdict === 'later') return
      if (verdict === 'love') haptics.success()
      else vibrate()
      if ((verdict === 'love' || verdict === 'expo') && decided) {
        // « Waouh » : grand feu d'artifice aux couleurs des sujets (ticket n°26).
        const colors = mixedColors(
          decided.subjects
            .map((c) => subjects.find((s) => s.id === c.id))
            .filter((item) => item !== undefined),
        )
        const category = CATEGORIES.find((c) => c.id === decided.category)
        const card = document.querySelector('.sort-card.on-top') as HTMLElement | null
        const heart = document.querySelector<HTMLElement>('.love-spot.shown .love-flask')
        burstFrom(
          verdict === 'love' ? (heart ?? card) : card,
          colors.length > 0 ? colors : [category?.color ?? '#FF8FAB', '#FF8FAB'],
          true,
        )
        // « Waouh » a son grand cœur : pas besoin d'un petit mot en plus.
        if (verdict === 'expo') cheer('🖼️', '#FF8FAB')
      }
    },
    [subjects, cheer, haptics],
  )

  /**
   * Une décision, par glissement, bouton ou clavier. La carte s'envole dans la direction
   * du geste, puis la photo suivante prend sa place. Sans tag, elle est gardée quand même : un
   * petit mot propose de la rappeler (demande du 22/12).
   */
  const commit = useCallback(
    (action: SwipeAction, release?: { offset: Point; velocity: Point }) => {
      const photo = queue.getState().current
      if (!draft || !photo || flying.current || returned) return
      // Une étiquette encore en vol compte déjà.
      const complete = launched.current
        .filter(
          ({ photoId, subject }) =>
            photoId === draft.photoId && !draft.subjects.some((chosen) => chosen.id === subject.id),
        )
        .reduce((filled, { subject }) => toggleSubject(filled, subject), draft)
      launched.current = []
      const verdict: Verdict | null = action === 'reject' || action === 'later' ? null : action
      const decided = verdict ? decide(complete, verdict, categoryOf(complete, subjects)) : null
      setCalling(null)
      flying.current = true
      setDragging(false)
      const heart =
        action === 'love' ? heartSpot(stage.current, release?.offset ?? { x: 0, y: 0 }, loveUp) : null
      if (heart && !loveUp) setWow((previous) => ({ ...heart.at, key: (previous?.key ?? 0) + 1 }))
      const away = heart
        ? flightIntoHeart(heart.fromCard)
        : flightOf(action, { width: window.innerWidth, height: window.innerHeight }, release)
      setFlight(away)
      setOffset({ x: away.x, y: away.y })
      celebrateDecision(verdict ?? (action as 'reject' | 'later'), decided)
      setTimeout(() => {
        if (action === 'reject') reject()
        else if (action === 'later') putOff()
        else if (decided) {
          finish(decided)
          if (action === 'love' && loveUp) setPicking(photo)
        }
        // Le toast suit la dernière photo : il se met à jour, ou s'en va.
        setUntagged(decided && !isTagged(decided) ? { photo, draft: complete } : null)
        if (action !== 'later') bumpCombo()
      }, away.ms)
    },
    [draft, queue, subjects, celebrateDecision, reject, putOff, finish, bumpCombo, loveUp, returned],
  )
  // Le cœur se remplit sans que l'écran change : à la fin, il lui faut la décision du moment.
  const commitRef = useRef(commit)
  commitRef.current = commit

  useEffect(() => {
    if (!wow) return
    const timer = window.setTimeout(() => setWow(null), WOW_MS)
    return () => window.clearTimeout(timer)
  }, [wow])
  // L'écran se ferme pendant qu'on tient la photo : rien ne doit partir après coup.
  useEffect(
    () => () => {
      if (gesture.current?.holdTimer) clearTimeout(gesture.current.holdTimer)
    },
    [],
  )

  /** Un sujet posé ou retiré (carte, appui long ou recherche) : tampon, son, petit mot. */
  const toggle = useCallback(
    (
      subject: SubjectOption,
      via: ChosenSubject['via'],
      element: HTMLElement | null,
      at?: { x: number; y: number },
    ) => {
      if (!draft) return
      const wasChosen = draft.subjects.some((chosen) => chosen.id === subject.id)
      if (!wasChosen) {
        vibrate()
        // Plusieurs sujets : leurs couleurs se mélangent dans le feu d'artifice (ticket n°26).
        const chosen = [...draft.subjects.map((c) => subjects.find((s) => s.id === c.id)), subject].filter(
          (item) => item !== undefined,
        )
        burstFrom(
          element ?? (document.querySelector('.sort-card.on-top') as HTMLElement | null),
          mixedColors(chosen),
        )
        spring(element)
        cheer(subject.emoji ?? '✨', subject.color ?? '#F2A93B')
      }
      // Collé là où la carte a atterri, sinon à la prochaine place libre.
      const taken = [
        ...draft.subjects.flatMap((chosen) => (chosen.at ? [chosen.at] : [])),
        ...(draft.categoryAt ? [draft.categoryAt] : []),
      ]
      setDraft(toggleSubject(draft, { id: subject.id, via, at: at ?? freeSpot(taken) }))
    },
    [draft, cheer, subjects],
  )

  const launch = (subject: SubjectOption, via: ChosenSubject['via'], at: Point) => {
    if (draft && !flying.current)
      launched.current.push({ photoId: draft.photoId, subject: { id: subject.id, via, at } })
  }
  /** L'étiquette se colle, sauf si sa photo est déjà partie (avec elle). */
  const land = (subject: SubjectOption, via: ChosenSubject['via'], at: Point) => {
    const index = launched.current.findIndex(
      (token) => token.photoId === draft?.photoId && token.subject.id === subject.id,
    )
    if (index < 0) return
    launched.current.splice(index, 1)
    if (!draft?.subjects.some((chosen) => chosen.id === subject.id)) toggle(subject, via, null, at)
  }
  // Le vol dure plus longtemps qu'un affichage : à l'arrivée, il lui faut la fiche du moment.
  const landRef = useRef(land)
  landRef.current = land

  /** « Autre… » ne trouve pas le sujet : on le crée et on le pose. */
  const createSubject = useCallback(
    async (label: string) => {
      if (!draft) return
      const category = categoryOf(draft, subjects) ?? 'animals'
      try {
        const { tag } = await createTag({ label, kind: 'subject', category })
        addSubject(tag)
        toggle(tag, 'search', null)
      } catch {
        window.alert('Impossible de créer ce tag pour le moment. Vérifie la connexion.')
      }
    },
    [draft, subjects, addSubject, toggle],
  )

  /** Tag rapide posé ou retiré (ticket n°23). */
  const toggleQuick = useCallback(
    (tag: Pick<TagDto, 'id' | 'kind'>) => {
      if (!draft || tag.kind === 'subject') return
      setDraft(toggleQuickTag(draft, { id: tag.id, kind: tag.kind }))
    },
    [draft],
  )

  /** « + » des tags rapides : crée le tag (ticket n°21) et le pose aussitôt. */
  const createQuickTag = useCallback(
    async ({ label, emoji, color }: BubbleFields) => {
      try {
        const { tag } = await createTag({ label, kind: 'free', emoji, color })
        addQuickTag(tag)
        if (draft && !draft.quickTags.some((applied) => applied.id === tag.id)) {
          setDraft(toggleQuickTag(draft, { id: tag.id, kind: tag.kind }))
        }
      } catch {
        window.alert('Impossible de créer ce tag pour le moment. Vérifie la connexion.')
      }
    },
    [draft, addQuickTag],
  )

  /** Rouvrir une photo déjà triée ou écartée (ticket n°22) : elle repart de zéro. */
  const reopen = useCallback(
    (entry: HistoryEntry) => {
      record({ type: 'photo.reset', photoId: entry.photo.id })
      // Les autres photos de sa rafale sortent aussi de la corbeille (ticket n°34).
      for (const photoId of entry.burstRejected ?? []) record({ type: 'photo.restore', photoId })
      if (entry.burstRejected) queue.forget(entry.burstRejected)
      removeFromHistory(entry.photo.id)
      if (entry.session) uncount(entry.session)
      queue.reopen(entry.photo)
      setShowHistory(false)
    },
    [queue, removeFromHistory, uncount],
  )

  /** « Taguer » : la photo gardée sans tag revient, avec ce qui était déjà réglé dessus. */
  const recallUntagged = (from: DOMRect | null) => {
    const entry = untagged && history.find((item) => item.photo.id === untagged.photo.id)
    setUntagged(null)
    if (!entry) return
    saveDraft({ draft: untagged.draft })
    setCalling(entry.photo.id)
    if (from && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      setReturning({ photo: entry.photo, from })
    reopen(entry)
  }

  /** La suite d'un « Waouh » vers le haut : le choix remplace ce que proposaient les règles. */
  const chooseUsages = (choice: WowChoice) => {
    if (!picking) return
    vibrate()
    for (const usage of ['expo', 'insta'] as const)
      record({
        type: 'photo.usage',
        photoId: picking.id,
        usage,
        enabled: choice === usage || choice === 'both',
        forced: true,
      })
  }

  /**
   * Retrier une photo depuis la galerie : si elle est dans l'historique du téléphone, c'est
   * comme l'annuler ; sinon (triée un autre jour) elle repasse simplement en tête du tri.
   */
  const reopenPhoto = useCallback(
    (photo: PhotoCard) => {
      const entry = history.find((item) => item.photo.id === photo.id)
      if (entry) {
        reopen(entry)
        return
      }
      record({ type: 'photo.reset', photoId: photo.id })
      queue.reopen(photo)
      setShowHistory(false)
    },
    [history, reopen, queue],
  )
  /** Sortie de la corbeille depuis la galerie ouverte pendant le tri : elle revient dans la file. */
  const restorePhoto = useCallback(
    (photo: LibraryPhoto) => {
      const entry = history.find((item) => item.photo.id === photo.id)
      removeFromHistory(photo.id)
      // Déjà rangée avant d'être écartée, elle retrouve son dossier : rien à trier.
      if (photo.category !== null) return
      if (entry?.session) uncount(entry.session)
      queue.putBack(photo)
    },
    [queue, history, removeFromHistory, uncount],
  )
  const reopenPhotoRef = useRef(reopenPhoto)
  reopenPhotoRef.current = reopenPhoto

  // « Retrier » touché dans la galerie ouverte depuis l'accueil : la photo attend l'écran de tri.
  useEffect(() => {
    const pending = takePendingReopen()
    if (pending) void queue.start().then(() => reopenPhotoRef.current(pending))
  }, [queue])

  /** Annuler : la dernière photo triée ou écartée revient à l'écran. */
  const undo = useCallback(() => {
    const last = history[0]
    if (last) reopen(last)
  }, [history, reopen])

  const ai = aiMode === 'off' ? null : aiFor(current)
  const aiTop = ai?.suggestions[0]
  /** La carte qui brille : le sujet dont l'IA est sûre, ou qu'elle place nettement devant. */
  const aiPick =
    aiTop && (ai?.confident === aiTop.tagId || aiTop.score >= AI_SHINY_SCORE) ? aiTop.tagId : null
  const suggestions = current
    ? suggestSubjects({
        category: null,
        subjects,
        fromFolder: current.suggestions.map((s) => s.tagId),
        fromAi: (ai?.suggestions ?? [])
          .filter((entry, index) => index === 0 || entry.score >= AI_HAND_SCORE)
          .slice(0, 3)
          .map((entry) => entry.tagId),
        aiLeader: aiPick,
        fromBurst: subjectsOfBurst(current.burstId),
        recent,
        counts,
        limit: HAND_SIZE,
      })
    : []
  const chosenIds = new Set(draft?.subjects.map((subject) => subject.id) ?? [])
  const hand = cardsInHand(suggestions, subjects, chosenIds)
  /** Étiquettes perso de la roue : les plus récentes et les plus utilisées d'abord (ordre stable pendant la photo). */
  const wheelTags = rankQuickTags(quickTags, [], recentQuick)
  const wheelSource: WheelSource = { config: wheelConfig, subjects, quickTags: wheelTags }
  const wheelStyle = useWheelStyle()
  const bubble = useBubbleSize()
  const appliedTags = (draft?.quickTags ?? [])
    .map((applied) => quickTags.find((tag) => tag.id === applied.id))
    .filter((tag) => tag !== undefined)

  /** Position sur la photo (en %) d'un point de l'écran, pour y coller l'autocollant. */
  const onPhoto = (clientX: number, clientY: number) => {
    const photo = document.querySelector('.sort-card.on-top')?.getBoundingClientRect()
    if (!photo) return null
    const x = ((clientX - photo.left) / photo.width) * 100
    const y = ((clientY - photo.top) / photo.height) * 100
    if (x < 0 || x > 100 || y < 0 || y > 100) return null
    return { x: Math.min(88, Math.max(12, x)), y: Math.min(88, Math.max(12, y)) }
  }

  /** Une case choisie : sujet collé, catégorie seule (Détails, Autre), ou recherche. */
  const pickWheelItem = (item: WheelItem, at: { x: number; y: number } | null) => {
    if (!draft) return
    if (item.kind === 'subject') {
      if (!chosenIds.has(item.subject.id)) toggle(item.subject, 'search', null, at ?? undefined)
    } else if (item.kind === 'category') {
      vibrate()
      cheer(item.emoji, item.color)
      setDraft({ ...draft, category: item.category, categoryAt: at ?? { x: 50, y: 46 } })
    } else if (item.kind === 'search') {
      setSearching(true)
    } else if (item.kind === 'quick') {
      // Étiquette perso choisie dans la roue (retour du 04/12) : posée ou retirée.
      toggleQuick(item.tag)
    } else if (item.kind === 'create') {
      setCreatingTag(true)
    }
  }

  /** Éventail au toucher : une case ouvre le niveau suivant, Retour remonte, Fermer ferme, un sujet se pose. */
  const tapWheel = (index: number) => {
    if (!wheel) return
    const item = fanGeometry(wheel, wheelSource, wheelStyle, bubble.item).items[index]
    if (!item) return
    if (item.kind === 'close') {
      setWheel(null)
    } else if (opensSubWheel(item) || item.kind === 'back') {
      setWheel(stepInto(wheel, item))
    } else {
      setWheel(null)
      pickWheelItem(item, wheel.at)
    }
  }

  const editWheel = (index: number) => {
    const item = wheel && fanGeometry(wheel, wheelSource, wheelStyle, bubble.item).items[index]
    const key = item ? caseKey(item) : null
    if (!wheel || !item || !key) return
    vibrate()
    setEdit({ grabbed: key })
  }

  /** L'éventail s'ouvre à ce point de l'écran (toucher, clic, ou touche T au milieu de la photo). */
  const openWheelAt = (clientX: number, clientY: number) => {
    const area = stage.current
    if (!area) return
    const box = area.getBoundingClientRect()
    const local = { x: clientX - box.left, y: clientY - box.top }
    setWheel({
      path: [],
      page: 0,
      thumb: local,
      side: fanSide(local.x, box.width),
      box: { left: box.left, top: box.top, width: box.width, height: box.height },
      at: onPhoto(clientX, clientY),
      openedAt: performance.now(),
    })
  }

  /**
   * Sur la photo (retour du 04/12) : toucher = la roue, là où on a touché ; glisser = une
   * décision ; appui long = la loupe, tant que le doigt reste posé.
   */
  const stageHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!queue.getState().current || flying.current || returned || wheel) return
      // Seulement sur la photo (retour du 07/12) : un doigt qui rate la règle ne lance rien.
      if (!onTopPhoto(event.clientX, event.clientY)) return
      capturePointer(event)
      const started: Gesture = {
        x: event.clientX,
        y: event.clientY,
        startedAt: performance.now(),
        mode: 'pending',
        timer: null,
        samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }],
        reach: reachFrom(event.clientX, window.innerWidth),
        shown: { x: 0, y: 0 },
        pulled: 0,
        reached: false,
        hold: new LoveHold(holdTime.ms),
        holdTimer: null,
      }
      haptics.down(event.clientX)
      setAim({ reach: started.reach, holding: false })
      started.timer = setTimeout(() => {
        if (gesture.current !== started || started.mode !== 'pending') return
        started.mode = 'loupe'
        vibrate()
        setLoupe({ x: started.x, y: started.y })
      }, LONG_PRESS_MS)
      gesture.current = started
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      haptics.moved()
      const started = gesture.current
      if (!started) return
      const dx = event.clientX - started.x
      const dy = event.clientY - started.y
      started.samples = [
        ...started.samples.slice(-11),
        { x: event.clientX, y: event.clientY, t: event.timeStamp },
      ]
      if (started.mode === 'pending' && Math.hypot(dx, dy) > TAP_DISTANCE) {
        if (started.timer) clearTimeout(started.timer)
        started.mode = 'swipe'
        setDragging(true)
      }
      if (started.mode === 'swipe') {
        const shown = { x: loveUp ? dx : notched(dx, started.reach), y: dy }
        setOffset(shown)
        if (loveUp) {
          // Un cran quand le cœur est atteint : lâcher maintenant, c'est « Waouh ».
          const reading = readSwipe(dx, dy, started.reach, 'love')
          const reached = reading.action === 'love' && reading.committed
          if (reached && !started.reached) haptics.notch()
          started.reached = reached
        }
        const inside = !loveUp && inLoveZone(dx, dy, started.reach, started.hold.inside)
        if (inside !== started.hold.inside) {
          const now = performance.now()
          const ms = inside ? started.hold.enter(now) : started.hold.leave(now)
          const area = event.currentTarget.getBoundingClientRect()
          const heartY = heartHeight(event.clientY - area.top, area.height)
          // En sortant, le cœur se vide là où il est.
          setAim((aim) => ({
            reach: started.reach,
            holding: inside,
            heartY: inside ? heartY : aim?.heartY,
          }))
          if (started.holdTimer) clearTimeout(started.holdTimer)
          started.holdTimer = null
          if (inside) {
            haptics.startRamp(ms)
            started.holdTimer = setTimeout(() => {
              if (gesture.current !== started) return
              gesture.current = null
              setDragging(false)
              commitRef.current('love', { offset: started.shown, velocity: { x: 0, y: 0 } })
            }, ms)
          } else haptics.stopRamp()
        }
        // La photo qui bouge bouscule le liquide.
        if (inside || started.reached) flask.current?.push(dx - started.pulled)
        started.pulled = dx
        started.shown = shown
      }
      // La loupe suit le doigt : on explore la photo en le déplaçant.
      if (started.mode === 'loupe') setLoupe({ x: event.clientX, y: event.clientY })
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      haptics.up()
      const started = gesture.current
      gesture.current = null
      if (!started) return
      if (started.timer) clearTimeout(started.timer)
      if (started.holdTimer) clearTimeout(started.holdTimer)
      if (started.hold.inside) haptics.stopRamp()
      if (started.mode === 'loupe') {
        setLoupe(null)
        return
      }
      if (started.mode === 'pending') {
        // Un toucher : l'éventail s'ouvre là où on a touché (le sujet s'y collera).
        openWheelAt(started.x, started.y)
        return
      }
      setDragging(false)
      const released = { x: event.clientX - started.x, y: event.clientY - started.y }
      const velocity = velocityOf([
        ...started.samples,
        { x: event.clientX, y: event.clientY, t: event.timeStamp },
      ])
      const reading = readSwipe(released.x, released.y, started.reach, loveUp ? 'love' : 'usages')
      if (reading.action && decides(reading, released, velocity))
        commit(reading.action, {
          offset: { x: loveUp ? released.x : notched(released.x, started.reach), y: released.y },
          velocity,
        })
      else setOffset({ x: 0, y: 0 })
    },
    onPointerCancel: () => {
      if (gesture.current?.timer) clearTimeout(gesture.current.timer)
      if (gesture.current?.holdTimer) clearTimeout(gesture.current.holdTimer)
      haptics.up()
      haptics.stopRamp()
      gesture.current = null
      setDragging(false)
      setLoupe(null)
      setOffset({ x: 0, y: 0 })
    },
  }

  /** La photo du dessus est visible : on note le temps écoulé depuis le geste. */
  const onShown = useCallback(
    (photo: PhotoCard) => {
      const started = pending.current
      if (!started || started.id !== photo.id) return
      pending.current = null
      requestAnimationFrame(() => {
        metrics.record(performance.now() - started.startedAt, started.wasReady)
        if (showMetrics) setStats(metrics.stats())
      })
    },
    [metrics],
  )

  /**
   * Le clavier (ticket n°31, version ordinateur) : les touches viennent de lib/shortcuts, la
   * même liste que la fenêtre d'aide. Une fenêtre ouverte par-dessus (réglages, recherche,
   * fin de partie…) garde le clavier pour elle : on ne trie pas une photo cachée.
   */
  const overlayOpen =
    burstOpen ||
    showSettings ||
    searching ||
    creatingTag ||
    showHistory ||
    pileSheet !== null ||
    sessionDialog !== null ||
    celebrations.length > 0 ||
    picking !== null ||
    (showTutorial && current !== null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.defaultPrevented || overlayOpen) return
      const command = sortCommand(event)
      if (showKeys) {
        if (command?.type === 'help' || command?.type === 'close') {
          event.preventDefault()
          setShowKeys(false)
        }
        return
      }
      if (zooming) {
        // Espace referme le zoom ; Échap, le zoom s'en occupe lui-même.
        if (command?.type === 'zoom') {
          event.preventDefault()
          setZooming(false)
        }
        return
      }
      if (command?.type === 'undo') {
        event.preventDefault()
        undo()
        return
      }
      if (wheel) {
        if (event.key === 'Escape') {
          if (edit) setEdit(null)
          else setWheel(null)
          return
        }
        // Les flèches passent d'une case à l'autre de l'éventail ; Entrée la choisit. Les cases
        // vont de bas en haut (grand arc) ou de gauche à droite (éventail).
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
        if (step && !edit) {
          event.preventDefault()
          moveWheelFocus(step)
        }
        return
      }
      if (!command) return
      // Entrée et Espace trient même si une carte cliquée a gardé le focus : preventDefault
      // empêche alors le navigateur de « recliquer » la carte.
      if (command.type !== 'close') event.preventDefault()
      switch (command.type) {
        case 'swipe':
          commit(loveUp && command.action === 'both' ? 'love' : command.action)
          break
        case 'card': {
          const card = hand[command.index]
          if (!card) break
          // Comme un clic : la carte se tasse et son étiquette file sur la photo.
          const element = document.querySelector<HTMLButtonElement>(
            `.hand-card[data-id="${CSS.escape(card.id)}"]`,
          )
          if (element) element.click()
          else toggle(card, 'suggestion', null)
          break
        }
        case 'help':
          setShowKeys(true)
          break
        case 'search':
          if (current) setSearching(true)
          break
        case 'wheel': {
          const photo = document.querySelector('.sort-card.on-top')?.getBoundingClientRect()
          if (!photo || !current) break
          openWheelAt(photo.left + photo.width / 2, photo.top + photo.height / 2)
          focusWheel.current = true
          break
        }
        case 'dial':
          dialControl.current?.step(command.direction)
          break
        case 'tool':
          if (dialTools.length > 1) setToolIndex((index) => (index + 1) % dialTools.length)
          break
        case 'zoom':
          if (current) setZooming(true)
          break
        case 'close':
          onClose()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /** Éventail ouvert au clavier : la première case prend le focus, les flèches la déplacent. */
  const focusWheel = useRef(false)
  useEffect(() => {
    if (!wheel || !focusWheel.current) return
    focusWheel.current = false
    requestAnimationFrame(() => moveWheelFocus(0))
  }, [wheel])

  const cards = [state.current, state.next].filter((photo): photo is PhotoCard => photo !== null)
  const done = !state.current && !state.loading && !state.error && state.remaining === 0

  /**
   * Tri infini (mode test, demande du 04/12) : tout est trié → on attend que les derniers
   * gestes soient partis, le serveur remet tout à trier, et un nouveau tour commence. En
   * production, la route n'existe pas : on reste sur « Bravo, tout est trié ».
   */
  const [endlessOff, setEndlessOff] = useState(false)
  const recycling = useRef(false)
  useEffect(() => {
    if (!done || endlessOff || recycling.current) return
    recycling.current = true
    void (async () => {
      // Les derniers gestes doivent arriver avant la remise à zéro, sinon ils la défont.
      for (let tries = 0; tries < 10 && outbox.getState().pending > 0; tries += 1) {
        await outbox.flush()
        if (outbox.getState().pending > 0) await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      const recycled = outbox.getState().pending === 0 && (await recyclePhotos())
      if (recycled) await queue.restart()
      else setEndlessOff(true)
      recycling.current = false
    })()
  }, [done, endlessOff, queue])
  const reading = dragging ? readSwipe(offset.x, offset.y, aim?.reach, loveUp ? 'love' : 'usages') : null
  const holding = dragging && aim?.holding === true
  const look = reading?.action ? SWIPE_LOOK[reading.action] : null
  /** Vers le haut : le cœur attend en haut, se remplit quand on y est, et avale la photo. */
  const swallowing = loveUp && flight?.scale !== undefined
  const lifting = swallowing || (loveUp && reading?.action === 'love')
  const stickers: Sticker[] = (draft?.subjects ?? []).flatMap((chosen, index) => {
    const subject = subjects.find((item) => item.id === chosen.id)
    if (!subject) return []
    return [
      {
        key: subject.id,
        emoji: subject.emoji ?? '🏷️',
        label: subject.label,
        color: subject.color ?? '#F2A93B',
        at: chosen.at ?? DEFAULT_SPOTS[index % DEFAULT_SPOTS.length] ?? { x: 50, y: 46 },
      },
    ]
  })
  const chosenCategory = draft?.category ? CATEGORIES.find((c) => c.id === draft.category) : undefined
  if (chosenCategory && draft?.categoryAt) {
    stickers.push({
      key: `category-${chosenCategory.id}`,
      emoji: chosenCategory.emoji,
      label: chosenCategory.label,
      color: chosenCategory.color,
      at: draft.categoryAt,
    })
  }
  const fan = wheel ? fanGeometry(wheel, wheelSource, wheelStyle, bubble.item) : null
  /** Le chemin dans la roue (« Animaux », « Big Five ») ; rien à la racine. */
  const trail = wheel ? wheelTrail(wheelConfig, wheel.path).filter(Boolean) : []

  return (
    <main
      ref={screen}
      className={look ? 'sort swiping' : 'sort'}
      style={
        {
          '--ambient': ambientCss(ambient),
          '--swipe': reading?.progress ?? 0,
          '--tint': look?.tint ?? '255 92 122',
        } as CSSProperties
      }
    >
      <header className="sort-top">
        <button type="button" className="glass-round" onClick={onClose} aria-label="Retour à l'accueil">
          <CloseIcon />
        </button>
        <VersionTag>
          <DevMenu onPick={(choice) => void showTestBurst(choice)} />
        </VersionTag>
        <div className="sort-tools">
          {desktop && (
            <span
              className="sort-tokens"
              title="Jetons gagnés aux paliers : ils serviront à décorer la Réserve"
            >
              <Emoji char="🪙" /> {tokens}
            </span>
          )}
          <button
            type="button"
            className="glass-round"
            onClick={undo}
            disabled={history.length === 0}
            aria-label="Annuler la dernière photo"
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="glass-round"
            onClick={() => setShowHistory(true)}
            aria-label="Photos triées"
          >
            <GalleryIcon />
          </button>
          <button
            type="button"
            className="glass-round"
            onClick={() => setShowSettings(true)}
            aria-label="Réglages"
          >
            <GearIcon size={22} />
          </button>
        </div>
      </header>

      <div className="sort-stage" ref={stage} {...stageHandlers}>
        {look && reading?.action && !lifting && (
          <p className={`swipe-hint ${reading.action}${holding ? ' holding' : ''}`} aria-hidden="true">
            {look.tiles ? (
              <UsageTiles tiles={look.tiles} />
            ) : (
              <Emoji char={look.emoji} className="swipe-hint-emoji" />
            )}
            <span>{look.label}</span>
          </p>
        )}
        {/*
          Le cœur de « Waouh » (retour du 22/12) : rien tant qu'on ne fait que garder. Il apparaît au
          bord droit quand on tient la photo dans la zone. Toujours monté : son liquide est prêt.
        */}
        <div
          className={['love-spot', loveUp && 'up', (holding || lifting) && 'shown'].filter(Boolean).join(' ')}
          style={loveUp ? undefined : { top: aim?.heartY ?? '40%' }}
          aria-hidden="true"
        >
          <LoveFlask
            filling={loveUp ? swallowing || (lifting && reading?.committed === true) : holding}
            holdMs={loveUp ? LIFT_FILL_MS : holdTime.ms}
            handle={flask}
          />
          <small className="love-hold-label">{loveUp ? 'Waouh !' : 'Maintiens…'}</small>
        </div>
        {/* La règle photo juste sous la photo : le paquet lui garde sa place (retour du 07/12). */}
        <div
          className={current && draft ? 'sort-deck with-dial' : 'sort-deck'}
          style={{ '--ratio': photoRatio(current) } as CSSProperties}
        >
          {/* Sous la photo : l'interrupteur invisible qui fait vibrer l'iPhone pendant le geste. */}
          <div className="haptic-pad" ref={haptics.attach} aria-hidden="true" />
          {/*
            Entre l'en-tête et la photo (retour du 07/12) : les écartées, ce qu'il reste à trier,
            les gardées. Les deux tas s'ouvrent pour revoir ou annuler les photos de la partie.
          */}
          <div className="sort-stats">
            {session && isActive(session) ? (
              <Pile
                side="rejected"
                count={session.rejected}
                label="Écartées"
                onOpen={() => setPileSheet('rejected')}
              />
            ) : (
              <span />
            )}
            <span className="sort-remaining" aria-live="polite">
              <RollingNumber
                value={
                  session && isActive(session) && session.goal !== null
                    ? Math.max(0, session.goal - session.done)
                    : state.remaining
                }
              />
              <small>
                {session && isActive(session) && session.goal !== null ? 'avant l’objectif' : 'à trier'}
                {sync.pending > 0 && (
                  <span
                    role="img"
                    className={sync.error ? 'sync-dot offline' : 'sync-dot'}
                    title={
                      sync.error
                        ? `${sync.pending} geste(s) en attente : envoi dès le retour du réseau`
                        : `${sync.pending} geste(s) en cours d'envoi`
                    }
                    aria-label={sync.error ? 'Hors connexion, rien n’est perdu' : 'Envoi en cours'}
                  />
                )}
              </small>
            </span>
            {session && isActive(session) ? (
              <Pile
                side="kept"
                count={session.done - session.rejected}
                label="Gardées"
                onOpen={() => setPileSheet('kept')}
              />
            ) : (
              <span />
            )}
          </div>
          {combo.count >= 2 && (
            <p key={combo.key} className="combo-badge">
              <Emoji char="🔥" /> Combo ×{combo.count}
            </p>
          )}
          {cards.map((photo) => {
            const onTop = photo.id === state.current?.id
            return (
              <SortCard
                key={photo.id}
                photo={photo}
                onTop={onTop}
                away={returned && onTop}
                onShown={onShown}
                offset={onTop ? offset : null}
                dragging={dragging}
                flight={flight}
              >
                {onTop && <Stickers stickers={stickers} />}
                {onTop && (
                  <AspectChips
                    sharpness={draft?.sharpness ?? null}
                    aspects={draft?.aspects}
                    burst={burstMarksById[photo.id]}
                  />
                )}
                {onTop && appliedTags.length > 0 && (
                  <PhotoTags tags={appliedTags} onRemove={(tag) => toggleQuick(tag)} />
                )}
                {onTop && !wheel && photo.burstId && (photo.burstSize ?? 1) >= 2 && (
                  // Des photos similaires attendent (ticket n°34) : en bas au milieu de la photo.
                  <button
                    type="button"
                    className="burst-button glass"
                    aria-label={`Comparer avec ${(photo.burstSize ?? 1) - 1} photos similaires`}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => setBurstOpen(true)}
                  >
                    Comparer avec <span className="burst-button-count">{(photo.burstSize ?? 1) - 1}</span>
                    <ChevronRightIcon size={16} />
                  </button>
                )}
                {onTop && !wheel && (
                  // Dans le coin de la photo, comme le plein écran d'une vidéo (retour du 07/12).
                  <button
                    type="button"
                    className="zoom-button glass"
                    aria-label="Agrandir la photo"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => setZooming(true)}
                  >
                    <ExpandIcon />
                  </button>
                )}
              </SortCard>
            )
          })}
          {current && draft && (
            <PhotoDial
              tool={aspectTool}
              tools={dialTools}
              sound={photoTools.sound}
              index={stopIndex(aspectTool, {
                sharpness: draft.sharpness,
                tagId: draft.aspects?.[aspectTool.id] ?? null,
              })}
              onNextTool={() => setToolIndex((index) => (index + 1) % dialTools.length)}
              control={dialControl}
              onChange={(stop) =>
                setDraft((previous) => {
                  if (!previous) return previous
                  if (aspectTool.id === FOCUS_TOOL.id)
                    return { ...previous, sharpness: FOCUS_SHARPNESS[stop] ?? 3 }
                  return setAspect(previous, aspectTool.id, aspectTool.stops[stop]?.tagId ?? null)
                })
              }
            />
          )}
        </div>
        {wheel && fan && (wheelStyle === 'arc' || wheelStyle === 'arc-glass') && (
          <ArcWheel
            skin={wheelStyle === 'arc-glass' ? 'glass' : 'marble'}
            items={fan.items}
            side={wheel.side}
            level={`${wheel.path.join('/')}#${wheel.page}`}
            trail={trail}
            appliedIds={new Set(draft?.quickTags.map((tag) => tag.id) ?? [])}
            onPick={tapWheel}
            onLongPress={editWheel}
            handedOff={edit !== null}
            onClose={() => {
              if (performance.now() - wheel.openedAt > 350) setWheel(null)
            }}
          />
        )}
        {wheel && fan && (wheelStyle === 'fan' || wheelStyle === 'glass' || wheelStyle === 'ring') && (
          <Fan
            variant={wheelStyle}
            items={fan.items}
            positions={fan.positions}
            anchor={fan.anchor}
            itemSize={fan.itemSize}
            overlay
            trail={trail}
            active={null}
            appliedIds={new Set(draft?.quickTags.map((tag) => tag.id) ?? [])}
            level={`${wheel.path.join('/')}#${wheel.page}`}
            interactive
            onPick={tapWheel}
            onLongPress={editWheel}
            handedOff={edit !== null}
            onClose={() => {
              if (performance.now() - wheel.openedAt > 350) setWheel(null)
            }}
          />
        )}
        {wow && (
          <p
            key={wow.key}
            className="wow-sent"
            style={{ left: wow.x, top: wow.y, '--home': `${wow.home}px` } as CSSProperties}
            role="status"
          >
            <FullHeart />
            <span>WAOUH</span>
          </p>
        )}
        {aiNotice && (
          <button type="button" className="ai-notice" onClick={() => setAiNotice(null)}>
            <Emoji char="✨" /> {aiNotice}
          </button>
        )}
        {later > 0 && (
          <p key={later} className="later-toast">
            ⏳ Elle reviendra plus tard
          </p>
        )}
        {feedback && (
          <p
            key={feedback.key}
            className="sort-cheer"
            style={{ '--cheer-color': feedback.color } as CSSProperties}
          >
            <Emoji char={feedback.emoji} /> {feedback.text}
          </p>
        )}
        {!state.current && (
          <p className="sort-message">
            {done && !endlessOff
              ? '🔁 Tout est trié ! Mode test : on recommence…'
              : done
                ? 'Bravo, tout est trié ! 🎉'
                : state.error
                  ? 'Impossible de charger les photos. Vérifie la connexion.'
                  : 'Chargement des photos…'}
          </p>
        )}
      </div>

      {showMetrics && stats && (
        <p className="sort-metrics">
          {stats.shown} photos · médiane {stats.medianMs} ms · p95 {stats.p95Ms} ms · max {stats.maxMs} ms ·
          prêtes {stats.readyRate} %
        </p>
      )}

      <footer className="sort-controls">
        <Hand
          cards={hand}
          counts={counted ? counts : null}
          chosenIds={chosenIds}
          nextSpot={freeSpot([
            ...(draft?.subjects.flatMap((chosen) => (chosen.at ? [chosen.at] : [])) ?? []),
            ...(draft?.categoryAt ? [draft.categoryAt] : []),
          ])}
          shinyId={aiMode === 'shiny' ? aiPick : null}
          autoPlay={
            aiMode === 'auto' && current && ai?.confident ? { id: ai.confident, key: current.id } : null
          }
          layout={desktop ? 'grid' : 'fan'}
          calling={calling !== null && calling === current?.id && draft !== null && !isTagged(draft)}
          onLaunch={launch}
          onLand={(subject, via, at) => landRef.current(subject, via, at)}
          onToggle={toggle}
        />
      </footer>

      {desktop && (
        <nav className="keys-strip" aria-label="Raccourcis clavier">
          {SHORTCUT_STRIP.map(({ keys, label }) => (
            <span key={keys}>
              <kbd>{keys}</kbd> {label}
            </span>
          ))}
          <button type="button" className="keys-strip-help" onClick={() => setShowKeys(true)}>
            Tous les raccourcis
          </button>
        </nav>
      )}
      {showKeys && <KeysHelp onClose={() => setShowKeys(false)} />}

      {wheel && edit && (
        <WheelEdit
          wheelStyle={wheelStyle}
          place={wheel}
          path={wheel.path}
          grabbed={edit.grabbed}
          onGrabEnd={() => setEdit({ grabbed: null })}
          onPath={(path) => setWheel({ ...wheel, path, page: 0 })}
          onDone={() => setEdit(null)}
          store={{ subjects, quickTags, counts, addQuickTag, addSubject, removeTag, refresh }}
          tags={wheelTags}
          recent={recentQuick}
        />
      )}
      {creatingTag && (
        <BubbleSheet
          title="Nouveau tag"
          initial={{ label: '', emoji: '🏷️', color: '#9D7BD8' }}
          placeholder={freeName(
            'Nouveau tag',
            quickTags.map(({ label }) => label),
          )}
          maxLength={40}
          onCancel={() => setCreatingTag(false)}
          onDone={async (fields) => {
            await createQuickTag(fields)
            setCreatingTag(false)
          }}
        />
      )}
      {searching && (
        <SubjectSearch
          subjects={subjects}
          chosenIds={chosenIds}
          onToggle={(subject) => toggle(subject, 'search', null)}
          onCreate={createSubject}
          onClose={() => setSearching(false)}
        />
      )}
      {picking && (
        <WowPicker
          key={picking.id}
          photo={picking}
          onChoose={chooseUsages}
          onClose={() => setPicking(null)}
        />
      )}
      {zooming && current && <ZoomView photo={current} onClose={() => setZooming(false)} />}
      {burstOpen && current?.burstId && (
        <BurstSheet
          burstId={current.burstId}
          currentId={current.id}
          initial={burstPick?.picks ?? null}
          onDone={applyBurstPicks}
          onClose={() => setBurstOpen(false)}
        />
      )}
      {loupe && current && <Loupe photo={current} finger={loupe} />}
      {showHistory && (
        <GalleryScreen
          onReopen={reopenPhoto}
          onRestore={restorePhoto}
          onClose={() => setShowHistory(false)}
        />
      )}
      {pileSheet && session && (
        <PileSheet
          side={pileSheet}
          entries={history.filter((entry) => entry.session && entry.at >= session.startedAt)}
          onSide={setPileSheet}
          onUndo={(entry) => {
            reopen(entry)
            setPileSheet(null)
          }}
          onClose={() => setPileSheet(null)}
        />
      )}
      {showSettings && (
        <SettingsPage
          onClose={() => setShowSettings(false)}
          onOpen={onOpen}
          onReplayTutorial={() => setShowTutorial(true)}
        />
      )}
      <Suspense>
        <UntaggedToast
          photo={untagged && !picking && !celebrations[0] ? untagged.photo : null}
          onTag={recallUntagged}
          onClose={() => setUntagged(null)}
        />
      </Suspense>
      {showTutorial && current && sessionDialog === null && !celebrations[0] && (
        <Tutorial loveUp={loveUp} onClose={() => setShowTutorial(false)} />
      )}
      {sessionDialog === 'start' && !celebrations[0] && (
        <SessionStart
          lastGoal={lastGoal}
          remaining={state.remaining}
          onStart={(goal) => {
            startSortSession(goal, tokens)
            setSessionDialog(null)
          }}
          onClose={onClose}
        />
      )}
      {sessionDialog === 'end' && session && !celebrations[0] && !picking && (
        <SessionEnd
          session={session}
          tokens={tokens}
          subjects={subjects}
          onAgain={() => setSessionDialog('start')}
          onHome={onClose}
        />
      )}
      {celebrations[0] && !picking && (
        <Celebration
          key={celebrations.length}
          milestone={celebrations[0]}
          subjects={subjects}
          onClose={() => setCelebrations((queued) => queued.slice(1))}
        />
      )}
    </main>
  )
}

/**
 * Une photo du paquet (ticket n°30) : grande carte aux coins arrondis, à la forme exacte de
 * la photo. La suivante attend juste derrière, un peu plus petite ; au passage, la même
 * image s'agrandit et devient la carte du dessus, sans rien recharger.
 */
function SortCard({
  photo,
  onTop,
  away,
  onShown,
  offset,
  dragging,
  flight,
  children,
}: {
  photo: PhotoCard
  onTop: boolean
  /** Encore en vol vers le paquet (photoReturn.ts). */
  away: boolean
  onShown: (photo: PhotoCard) => void
  /** Décalage pendant un glissement, ou l'envol après une décision. */
  offset: { x: number; y: number } | null
  dragging: boolean
  flight: Flight | null
  children?: React.ReactNode
}) {
  const ref = useRef<HTMLImageElement>(null)

  useEffect(() => {
    if (!onTop || !ref.current) return
    const image = ref.current
    // Déjà chargée (elle était affichée sous la précédente) : elle est visible tout de suite.
    if (image.complete && image.naturalWidth > 0) {
      onShown(photo)
      return
    }
    // Sinon, on attend qu'elle soit téléchargée et prête à peindre.
    image
      .decode()
      .then(() => onShown(photo))
      .catch(() => onShown(photo))
  }, [onTop, onShown, photo])

  const style = { '--ratio': photoRatio(photo) } as CSSProperties
  if (onTop && offset && (offset.x !== 0 || offset.y !== 0 || flight)) {
    const angle = Math.max(-16, Math.min(16, offset.x / 18))
    style.transform = `translate(${offset.x}px, ${offset.y}px) rotate(${angle}deg) scale(${flight?.scale ?? 1})`
    if (dragging) style.transition = 'none'
    else if (flight) style.transition = `transform ${flight.ms}ms ${flight.ease}`
  }

  return (
    <div className={`sort-card ${onTop ? 'on-top' : 'behind'}${away ? ' away' : ''}`} style={style}>
      <img
        ref={ref}
        className="sort-photo"
        src={photo.displayUrl}
        alt=""
        decoding="async"
        fetchPriority={onTop ? 'high' : 'auto'}
        draggable={false}
      />
      {children}
    </div>
  )
}

/**
 * Le cœur qui avale la photo : là où il se remplissait pendant le geste, sinon (clavier, ou
 * catégorie choisie après coup) au milieu de la photo. `at` se compte dans l'écran de tri,
 * et `home` est le chemin jusqu'au milieu de l'écran, `fromCard` depuis la place de la photo au repos.
 */
function heartSpot(
  stage: HTMLElement | null,
  shown: Point,
  up: boolean,
): { at: Point & { home: number }; fromCard: Point } | null {
  const card = stage?.querySelector('.sort-card.on-top')?.getBoundingClientRect()
  if (!stage || !card) return null
  const area = stage.getBoundingClientRect()
  const rest = { x: card.left + card.width / 2 - shown.x, y: card.top + card.height / 2 - shown.y }
  // La place du cœur dans la mise en page, pas à l'écran : il peut être encore en train de surgir.
  const spot = stage.querySelector<HTMLElement>(up ? '.love-spot' : '.love-spot.shown')
  const heart = spot
    ? { x: area.left + spot.offsetLeft + spot.offsetWidth / 2, y: area.top + spot.offsetTop }
    : rest
  return {
    at: {
      x: heart.x - area.left,
      y: heart.y - area.top,
      home: area.left + area.width / 2 - heart.x,
    },
    fromCard: { x: heart.x - rest.x, y: heart.y - rest.y },
  }
}

/** Marge autour de la photo où un geste compte encore, en pixels (un pouce déborde un peu). */
const PHOTO_SLOP = 10

/** Le doigt est-il posé sur la photo du dessus (et pas à côté, sur la règle ou les compteurs) ? */
function onTopPhoto(x: number, y: number): boolean {
  const box = document.querySelector('.sort-card.on-top')?.getBoundingClientRect()
  if (!box) return false
  return (
    x >= box.left - PHOTO_SLOP &&
    x <= box.right + PHOTO_SLOP &&
    y >= box.top - PHOTO_SLOP &&
    y <= box.bottom + PHOTO_SLOP
  )
}

/** Largeur sur hauteur de la photo (3/2 tant qu'on ne la connaît pas). */
function photoRatio(photo: { width: number; height: number } | null | undefined): number {
  return photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
}

/**
 * Un des deux tas de la partie (retour du 07/12) : les photos écartées s'empilent à gauche,
 * les gardées à droite, du côté où on les lance. Le tas grandit et le compteur tourne comme
 * celui d'un appareil argentique. Le toucher ouvre les photos du tas.
 */
function Pile({
  side,
  count,
  label,
  onOpen,
}: {
  side: 'kept' | 'rejected'
  count: number
  label: string
  onOpen: () => void
}) {
  const sheets = Math.min(3, count)
  return (
    <button
      type="button"
      className={`pile ${side}`}
      aria-label={`${count} ${label.toLowerCase()} : les revoir`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onOpen}
    >
      <span className="pile-stack" aria-hidden="true">
        {Array.from({ length: Math.max(1, sheets) }, (_, index) => (
          <span
            // La feuille du dessus change de clé à chaque photo : elle retombe sur le tas.
            key={index === sheets - 1 ? `top-${count}` : index}
            className={count === 0 ? 'pile-sheet empty' : 'pile-sheet'}
            style={{ '--i': index } as CSSProperties}
          />
        ))}
        <span className="pile-badge">{side === 'kept' ? '✓' : '✕'}</span>
      </span>
      <span className="pile-text" aria-hidden="true">
        <RollingNumber value={count} />
        <small>{label}</small>
      </span>
    </button>
  )
}

/** Un compteur à rouleaux : chaque chiffre défile jusqu'à sa valeur. */
function RollingNumber({ value }: { value: number }) {
  const digits = String(Math.max(0, value)).split('')
  return (
    <span className="rolling">
      <span className="sr-only">{value}</span>
      {digits.map((digit, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: la clé est le rang du chiffre (unités, dizaines…) : il roule au lieu de réapparaître.
          key={digits.length - index}
          className="rolling-digit"
          aria-hidden="true"
          style={{ '--digit': Number(digit) } as CSSProperties}
        >
          <span className="rolling-strip">0123456789</span>
        </span>
      ))}
    </span>
  )
}

/** Au-dessus de cette confiance, la carte devinée par l'IA brille (mode « carte brillante »). */
const AI_SHINY_SCORE = 0.5
/** Les suivantes suggérées par l'IA n'entrent dans la main qu'au-dessus de cette confiance. */
const AI_HAND_SCORE = 0.05

const AI_NOTICE_KEY = 'reserve:ai-paused-seen'

function readAiNoticeSeen(): string | null {
  try {
    return localStorage.getItem(AI_NOTICE_KEY)
  } catch {
    return null
  }
}

function writeAiNoticeSeen(resetsAt: string) {
  try {
    localStorage.setItem(AI_NOTICE_KEY, resetsAt)
  } catch {
    // Navigation privée : l'avis reviendra à la prochaine visite.
  }
}

const DRAFT_KEY = 'reserve:draft'

type SavedDraft = { draft: Draft }

function readSavedDraft(): SavedDraft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as SavedDraft | null
    return saved?.draft?.photoId ? saved : null
  } catch {
    return null
  }
}

function saveDraft(saved: SavedDraft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(saved))
  } catch {
    // stockage indisponible : la photo en cours repartira de zéro
  }
}
