import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { Milestone, PhotoCard, TagDto } from '../../shared/api'
import { CATEGORIES, type CategoryId } from '../../shared/catalog'
import { PHOTOS_PER_MILESTONE, type TagKind } from '../../shared/constants'
import { type Ambient, ambientCss, ambientOf, DEFAULT_AMBIENT } from '../lib/ambient'
import { createTag } from '../lib/api'
import { DisplayMetrics, type DisplayStats } from '../lib/displayMetrics'
import { burstFrom, mixedColors, spring } from '../lib/fireworks'
import type { HistoryEntry } from '../lib/history'
import { photoContext } from '../lib/photoContext'
import { rankQuickTags } from '../lib/quickTags'
import { isActive, isFinished } from '../lib/session'
import {
  type ChosenSubject,
  categoryOf,
  cycleSharpness,
  DEFAULT_SHARPNESS,
  type Draft,
  decide,
  gesturesForDraft,
  LOVE_LEVELS,
  newDraft,
  nextCheer,
  previewUsages,
  rejectGestures,
  toggleQuickTag,
  toggleSubject,
  toggleUsage,
  type Verdict,
} from '../lib/sortFlow'
import { onServerResponse, outbox, record } from '../lib/sortSession'
import { playPop, playWhoosh, unlockAudio, vibrate } from '../lib/sound'
import { type SubjectOption, suggestSubjects } from '../lib/subjectSuggestions'
import { capturePointer, readSwipe, SWIPE_LOOK, type SwipeAction, TAP_DISTANCE } from '../lib/swipe'
import { DEFAULT_SPOTS, freeSpot } from '../lib/throw'
import { useHistory } from '../lib/useHistory'
import { usePhotoQueue } from '../lib/usePhotoQueue'
import { useSortSession } from '../lib/useSortSession'
import { useSubjects } from '../lib/useSubjects'
import {
  FAN_ITEM,
  type FanSide,
  fanItems,
  fanLayout,
  fanSide,
  fitAnchor,
  nearestItem,
  type Offset,
  opensSubWheel,
  type WheelItem,
  wheelEmoji,
  wheelItems,
  wheelLabel,
} from '../lib/wheel'
import { ActionBar, SharpnessChip } from './sort/ActionBar'
import { CategorySheet } from './sort/CategorySheet'
import { Celebration } from './sort/Celebration'
import { Fan } from './sort/Fan'
import { cardsInHand, HAND_SIZE, Hand } from './sort/Hand'
import { HistorySheet } from './sort/HistorySheet'
import { CloseIcon, HistoryIcon, UndoIcon } from './sort/Icons'
import { QuickTags } from './sort/QuickTags'
import { SessionEnd, SessionStart } from './sort/SessionDialogs'
import { type Sticker, Stickers } from './sort/Stickers'
import { SubjectSearch } from './sort/SubjectSearch'
import { UsageChips } from './sort/UsageChips'
import { ZoomView } from './sort/ZoomView'

const showMetrics = new URLSearchParams(window.location.search).has('mesures')

type Feedback = { key: number; emoji: string; text: string; color: string }

/** Appui long sur la photo : au bout de ce délai sans bouger, la rangée des sujets apparaît. */
const LONG_PRESS_MS = 380
/** Un tap court sur la photo l'ouvre en grand. */
const TAP_MS = 300
/** Temps de l'envol de la carte avant la photo suivante. */
const FLY_MS = 200
/** Doigt arrêté sur une catégorie (ou « Retour ») : au bout de ce délai, l'éventail change de niveau. */
const DWELL_MS = 260
/** Après un changement de niveau, le doigt doit bouger d'autant avant de viser une case. */
const REARM_DISTANCE = 18
/** Combo : photos enchaînées à moins de ce délai l'une de l'autre (idée de Candy Crush). */
const COMBO_GAP_MS = 12_000

/**
 * L'éventail ouvert : par appui long (« press », on glisse sans lever le doigt) ou par la
 * carte 🎯 (« tap »). `path` = le niveau (catégorie, famille), `at` = où coller le sujet.
 */
type WheelState = {
  mode: 'press' | 'tap'
  path: string[]
  page: number
  /** Le pouce (point de départ de l'éventail), en px dans la zone de la photo. */
  thumb: Offset
  side: FanSide
  /** Taille de la zone, pour garder l'éventail visible. */
  box: { width: number; height: number }
  /** Case visée : son numéro, « back » (le titre « ‹ Retour » en haut), ou rien. */
  active: number | 'back' | null
  /** Après un changement de niveau, on attend que le doigt bouge avant de viser. */
  armedFrom: Offset | null
  at: Offset | null
}

/** Les cases, leur place et le point de départ de l'éventail, au niveau actuel. */
function fanGeometry(wheel: WheelState, subjects: SubjectOption[]) {
  const items = fanItems(wheel.path, subjects, wheel.page)
  const positions = fanLayout(items.length, wheel.side)
  const anchor = fitAnchor(wheel.thumb, positions, wheel.box)
  return { items, positions, anchor }
}

/** Le niveau suivant (ou précédent) après une case « catégorie », « famille », « Plus » ou « Retour ». */
function stepInto(wheel: WheelState, item: WheelItem, finger: Offset | null): WheelState {
  const base = { ...wheel, active: null, armedFrom: finger }
  if (item.kind === 'back') return { ...base, path: wheel.path.slice(0, -1), page: 0 }
  if (item.kind === 'more') return { ...base, page: item.page }
  if ('id' in item) return { ...base, path: [...wheel.path, item.id], page: 0 }
  return wheel
}

type Gesture = {
  x: number
  y: number
  startedAt: number
  mode: 'pending' | 'swipe' | 'wheel'
  timer: ReturnType<typeof setTimeout> | null
}

/**
 * Écran de tri (ticket n°30, deuxième temps de la refonte). Tout se passe sur un seul
 * écran : on pose les sujets avec les cartes de la main (ou un appui long sur la photo),
 * puis on décide d'un glissement ou d'un bouton :
 *
 * ← écarter · → garder · → loin : Waouh · ↑ Expo · ↓ plus tard.
 *
 * Rien n'est enregistré avant la décision ; tout part alors dans la boîte d'envoi, même
 * sans réseau. Les photos arrivent dans l'ordre tiré au hasard à l'import (ticket n°16).
 */
export function SortScreen({ onClose }: { onClose: () => void }) {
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
    tokens,
    applyServer,
  } = useSubjects()
  /** Paliers franchis à fêter, l'un après l'autre (ticket n°28). */
  const [celebrations, setCelebrations] = useState<Milestone[]>([])
  /** Dernier sujet trié : sa jauge « 7/10 » reste affichée (ticket n°28). */
  const [lastSubject, setLastSubject] = useState<string | null>(null)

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
  const [zooming, setZooming] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [searching, setSearching] = useState(false)
  /** Décision en attente de la catégorie (photo gardée sans aucun sujet). */
  const [awaitingCategory, setAwaitingCategory] = useState<Verdict | null>(null)
  /** Glissement en cours : décalage de la photo, en pixels. */
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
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
    setAwaitingCategory(null)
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

  /** Photo suivante, en notant le temps d'affichage (avec « ?mesures »). */
  const moveOn = useCallback(() => {
    const following = queue.getState().next
    if (following) {
      pending.current = { id: following.id, startedAt: performance.now(), wasReady: queue.isReady(following) }
    }
    queue.complete()
  }, [queue])

  /** La photo est décidée : on enregistre tout, puis on passe à la suivante. */
  const finish = useCallback(
    (finished: Draft) => {
      for (const item of gesturesForDraft(finished)) record(item)
      const photo = queue.getState().current
      remember(
        finished.subjects.map((subject) => subject.id),
        photo?.burstId ?? null,
      )
      rememberQuick(finished.quickTags.map((tag) => tag.id))
      if (finished.subjects[0]) setLastSubject(finished.subjects[0].id)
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
        })
        countInSession(sessionPhoto)
      }
      moveOn()
    },
    [queue, remember, rememberQuick, moveOn, subjects, addToHistory, countInSession],
  )

  const reject = useCallback(() => {
    const photo = queue.getState().current
    if (!photo) return
    for (const item of rejectGestures(photo.id)) record(item)
    const sessionPhoto = { rejected: true, love: null, subjectIds: [] }
    addToHistory({ photo, emoji: '🗑️', summary: 'Écartée', at: Date.now(), session: sessionPhoto })
    countInSession(sessionPhoto)
    moveOn()
  }, [queue, moveOn, addToHistory, countInSession])

  /** ↓ Plus tard : rien n'est décidé, la photo reviendra après les autres. */
  const putOff = useCallback(() => {
    queue.advance()
    setLater((key) => key + 1)
  }, [queue])

  /** Sons et confettis d'une décision. */
  const celebrateDecision = useCallback(
    (verdict: Verdict | 'reject' | 'later', decided: Draft | null) => {
      unlockAudio()
      if (verdict === 'reject' || verdict === 'later') {
        playWhoosh()
        return
      }
      vibrate()
      playPop(1 + Math.min(combo.count, 8) * 0.07)
      if ((verdict === 'love' || verdict === 'expo') && decided) {
        // « Waouh » : grand feu d'artifice aux couleurs des sujets (ticket n°26).
        const colors = mixedColors(
          decided.subjects
            .map((c) => subjects.find((s) => s.id === c.id))
            .filter((item) => item !== undefined),
        )
        const category = CATEGORIES.find((c) => c.id === decided.category)
        const card = document.querySelector('.sort-card.on-top') as HTMLElement | null
        burstFrom(card, colors.length > 0 ? colors : [category?.color ?? '#FF8FAB', '#FF8FAB'], true)
        cheer(verdict === 'expo' ? '🖼️' : '😍', '#FF8FAB')
      }
    },
    [combo.count, subjects, cheer],
  )

  /**
   * Une décision, par glissement, bouton ou clavier. La carte s'envole dans la direction
   * du geste, puis la photo suivante prend sa place. Une photo gardée sans sujet demande
   * d'abord sa catégorie.
   */
  const commit = useCallback(
    (action: SwipeAction | 'bof', chosenCategory: CategoryId | null = null) => {
      if (!draft || !queue.getState().current || flying.current) return
      const verdict: Verdict | null = action === 'reject' || action === 'later' ? null : action
      const decided = verdict ? decide(draft, verdict, chosenCategory ?? categoryOf(draft, subjects)) : null
      if (verdict && !decided) {
        setOffset({ x: 0, y: 0 })
        setAwaitingCategory(verdict)
        return
      }
      flying.current = true
      setDragging(false)
      const width = window.innerWidth
      const height = window.innerHeight
      setOffset(
        action === 'reject'
          ? { x: -width * 1.4, y: 40 }
          : action === 'expo'
            ? { x: 0, y: -height }
            : action === 'later'
              ? { x: 0, y: height }
              : { x: width * 1.4, y: 40 },
      )
      celebrateDecision(verdict ?? (action as 'reject' | 'later'), decided)
      setTimeout(() => {
        if (action === 'reject') reject()
        else if (action === 'later') putOff()
        else if (decided) finish(decided)
        if (action !== 'later') bumpCombo()
      }, FLY_MS)
    },
    [draft, queue, subjects, celebrateDecision, reject, putOff, finish, bumpCombo],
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
      unlockAudio()
      const wasChosen = draft.subjects.some((chosen) => chosen.id === subject.id)
      if (!wasChosen) {
        playPop(0.85 + Math.random() * 0.2)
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
        window.alert('Impossible de créer ce sujet pour le moment. Vérifie la connexion.')
      }
    },
    [draft, subjects, addSubject, toggle],
  )

  /** Tag rapide posé ou retiré (ticket n°23). */
  const toggleQuick = useCallback(
    (tag: TagDto) => {
      if (!draft || tag.kind === 'subject') return
      unlockAudio()
      const wasApplied = draft.quickTags.some((applied) => applied.id === tag.id)
      if (!wasApplied) playPop(1.5)
      setDraft(toggleQuickTag(draft, { id: tag.id, kind: tag.kind }))
    },
    [draft],
  )

  /** « + » des tags rapides : crée le tag (ticket n°21) et le pose aussitôt. */
  const createQuickTag = useCallback(
    async (label: string, kind: Exclude<TagKind, 'subject'>) => {
      try {
        const { tag } = await createTag({ label, kind })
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
      unlockAudio()
      playWhoosh()
      record({ type: 'photo.reset', photoId: entry.photo.id })
      removeFromHistory(entry.photo.id)
      if (entry.session) uncount(entry.session)
      queue.reopen(entry.photo)
      setShowHistory(false)
    },
    [queue, removeFromHistory, uncount],
  )

  /** Annuler : la dernière photo triée ou écartée revient à l'écran. */
  const undo = useCallback(() => {
    const last = history[0]
    if (last) reopen(last)
  }, [history, reopen])

  const suggestions = current
    ? suggestSubjects({
        category: null,
        subjects,
        fromFolder: current.suggestions.map((s) => s.tagId),
        fromBurst: subjectsOfBurst(current.burstId),
        recent,
        counts,
        limit: HAND_SIZE,
      })
    : []
  const chosenIds = new Set(draft?.subjects.map((subject) => subject.id) ?? [])
  const hand = cardsInHand(suggestions, subjects, chosenIds)

  /** Taille de la zone de la photo (l'éventail doit y tenir). */
  const stageBox = () => {
    const box = stage.current?.getBoundingClientRect()
    return { width: box?.width ?? window.innerWidth, height: box?.height ?? window.innerHeight }
  }
  const lastFinger = useRef<Offset>({ x: 0, y: 0 })
  /** L'éventail tel qu'il est maintenant (les gestes rapides ne doivent pas lire un état périmé). */
  const wheelNow = useRef<WheelState | null>(null)
  wheelNow.current = wheel

  // Doigt arrêté sur une catégorie (ou « Retour ») : au bout d'un instant, l'éventail change
  // de niveau. Le doigt repart ailleurs avant : rien ne se passe.
  useEffect(() => {
    if (wheel?.mode !== 'press' || wheel.active === null) return
    const aimed = wheel
    const target = wheel.active
    const item: WheelItem | undefined =
      target === 'back' ? { kind: 'back' } : fanGeometry(aimed, subjects).items[target]
    if (!item) return
    vibrate(5)
    if (!opensSubWheel(item) && item.kind !== 'back') return
    const timer = setTimeout(() => {
      playPop(1.6)
      setWheel((value) =>
        value === aimed ||
        (value && value.active === aimed.active && value.path === aimed.path && value.page === aimed.page)
          ? stepInto(aimed, item, lastFinger.current)
          : value,
      )
    }, DWELL_MS)
    return () => clearTimeout(timer)
  }, [wheel, subjects])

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
      unlockAudio()
      playPop(0.9)
      vibrate()
      cheer(item.emoji, item.color)
      setDraft({ ...draft, category: item.id, categoryAt: at ?? { x: 50, y: 46 } })
    } else if (item.kind === 'search') {
      setSearching(true)
    }
  }

  /** Éventail par taps (carte 🎯) : une case ouvre le niveau suivant, ou pose et ferme. */
  const tapWheel = (index: number) => {
    if (!wheel) return
    const item = fanGeometry(wheel, subjects).items[index]
    if (!item) return
    if (opensSubWheel(item) || item.kind === 'back') {
      playPop(1.6)
      setWheel(stepInto(wheel, item, null))
    } else {
      setWheel(null)
      pickWheelItem(item, null)
    }
  }

  /** Glisser la photo (une direction = une décision), appui long (la roue), tap (zoom). */
  const stageHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!queue.getState().current || flying.current || wheel) return
      capturePointer(event)
      const box = event.currentTarget.getBoundingClientRect()
      const local = { x: event.clientX - box.left, y: event.clientY - box.top }
      const at = onPhoto(event.clientX, event.clientY)
      const started: Gesture = {
        x: event.clientX,
        y: event.clientY,
        startedAt: performance.now(),
        mode: 'pending',
        timer: null,
      }
      started.timer = setTimeout(() => {
        if (gesture.current !== started || started.mode !== 'pending') return
        started.mode = 'wheel'
        vibrate()
        lastFinger.current = local
        setWheel({
          mode: 'press',
          path: [],
          page: 0,
          thumb: local,
          side: fanSide(local.x, box.width),
          box: { width: box.width, height: box.height },
          active: null,
          armedFrom: null,
          at,
        })
      }, LONG_PRESS_MS)
      gesture.current = started
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const started = gesture.current
      if (!started) return
      const dx = event.clientX - started.x
      const dy = event.clientY - started.y
      if (started.mode === 'pending' && Math.hypot(dx, dy) > TAP_DISTANCE) {
        if (started.timer) clearTimeout(started.timer)
        started.mode = 'swipe'
        setDragging(true)
      }
      if (started.mode === 'swipe') setOffset({ x: dx, y: dy })
      if (started.mode === 'wheel' && stage.current) {
        // On vise la case la plus proche du doigt, toujours d'après l'état le plus récent.
        const box = stage.current.getBoundingClientRect()
        const finger = { x: event.clientX - box.left, y: event.clientY - box.top }
        lastFinger.current = finger
        // « ‹ Retour » est le titre en haut de l'écran : on peut y glisser le doigt.
        const title = document.querySelector('.fan-caption.can-go-back')?.getBoundingClientRect()
        const onTitle =
          !!title &&
          event.clientX >= title.left - 16 &&
          event.clientX <= title.right + 16 &&
          event.clientY >= title.top - 16 &&
          event.clientY <= title.bottom + 16
        setWheel((value) => {
          if (value?.mode !== 'press') return value
          if (
            value.armedFrom &&
            Math.hypot(finger.x - value.armedFrom.x, finger.y - value.armedFrom.y) < REARM_DISTANCE
          ) {
            return value
          }
          const { positions, anchor } = fanGeometry(value, subjects)
          const active =
            onTitle && value.path.length > 0
              ? 'back'
              : nearestItem({ x: finger.x - anchor.x, y: finger.y - anchor.y }, positions, FAN_ITEM * 0.95)
          if (active === value.active && !value.armedFrom) return value
          return { ...value, armedFrom: null, active }
        })
      }
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      const started = gesture.current
      gesture.current = null
      if (!started) return
      if (started.timer) clearTimeout(started.timer)
      if (started.mode === 'wheel') {
        const current = wheelNow.current
        const item: WheelItem | null | undefined =
          current?.active === 'back'
            ? { kind: 'back' }
            : current && current.active !== null
              ? fanGeometry(current, subjects).items[current.active]
              : null
        if (current && item && (opensSubWheel(item) || item.kind === 'back')) {
          // Relâché sur une catégorie : l'éventail reste ouvert, on finit au toucher.
          setWheel({ ...stepInto(current, item, null), mode: 'tap' })
          return
        }
        setWheel(null)
        if (current && item) pickWheelItem(item, current.at)
        return
      }
      if (started.mode === 'pending') {
        if (performance.now() - started.startedAt < TAP_MS) setZooming(true)
        return
      }
      setDragging(false)
      const reading = readSwipe(event.clientX - started.x, event.clientY - started.y)
      if (reading.committed && reading.action) commit(reading.action)
      else setOffset({ x: 0, y: 0 })
    },
    onPointerCancel: () => {
      if (gesture.current?.timer) clearTimeout(gesture.current.timer)
      gesture.current = null
      setDragging(false)
      if (wheelNow.current?.mode === 'press') setWheel(null)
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undo()
        return
      }
      if (wheel) {
        if (event.key === 'Escape') setWheel(null)
        return
      }
      if (awaitingCategory) {
        const category = CATEGORIES[Number(event.key) - 1]
        if (category && /^[1-9]$/.test(event.key)) commit(awaitingCategory, category.id)
        else if (event.key === 'Escape') setAwaitingCategory(null)
        return
      }
      // Au clavier (ordinateur) : les flèches comme les glissements, 1 à 4 pour les cartes.
      const keys: Record<string, SwipeAction | 'bof'> = {
        ArrowLeft: 'reject',
        Backspace: 'reject',
        ArrowRight: 'keep',
        Enter: 'keep',
        ArrowUp: 'expo',
        ArrowDown: 'later',
        w: 'love',
        b: 'bof',
      }
      const action = keys[event.key]
      const card = /^[1-9]$/.test(event.key) ? hand[Number(event.key) - 1] : undefined
      if (action) {
        event.preventDefault()
        commit(action)
      } else if (card) {
        event.preventDefault()
        toggle(card, 'suggestion', null)
      } else if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wheel, awaitingCategory, commit, hand, toggle, undo, onClose])

  const cards = [state.current, state.next].filter((photo): photo is PhotoCard => photo !== null)
  const done = !state.current && !state.loading && !state.error && state.remaining === 0
  const reading = dragging ? readSwipe(offset.x, offset.y) : null
  const look = reading?.action ? SWIPE_LOOK[reading.action] : null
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
  const fan = wheel ? fanGeometry(wheel, subjects) : null
  /** Le fil d'Ariane de l'éventail (« Animaux › Big Five »), ou la case visée. */
  const fanCaption = (() => {
    if (!wheel || !fan) return ''
    const aimed = typeof wheel.active === 'number' ? fan.items[wheel.active] : undefined
    if (aimed && wheel.mode === 'press') return `${wheelEmoji(aimed)} ${wheelLabel(aimed)}`
    const names: string[] = []
    wheel.path.forEach((id, depth) => {
      const found = wheelItems(wheel.path.slice(0, depth), subjects).find(
        (item) => 'id' in item && item.id === id,
      )
      if (found) names.push(wheelLabel(found))
    })
    return names.length > 0 ? names.join(' › ') : 'Qu’est-ce qu’on voit ?'
  })()

  return (
    <main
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
        <div className="sort-pill glass" aria-live="polite">
          <p className="sort-pill-title">
            {session && isActive(session) && session.goal !== null ? (
              <span title="Partie en cours">
                {session.done}/{session.goal} · {Math.round((session.done / session.goal) * 100)} %
              </span>
            ) : (
              <span>{state.remaining} à trier</span>
            )}
            <span className="sort-tokens" title="Tokens gagnés">
              🪙 {tokens}
            </span>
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
          </p>
          {current && <p className="sort-pill-sub">{photoContext(current)}</p>}
        </div>
        <div className="sort-tools">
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
            aria-label="Dernières photos"
          >
            <HistoryIcon />
          </button>
        </div>
      </header>

      <div className="sort-stage" ref={stage} {...stageHandlers}>
        {look && reading?.action && (
          <p className={`swipe-hint ${reading.action}`} aria-hidden="true">
            <span className="swipe-hint-emoji">{look.emoji}</span>
            <span>{look.label}</span>
          </p>
        )}
        {current && draft && (
          <QuickTags
            tags={rankQuickTags(
              quickTags,
              draft.quickTags.map((tag) => tag.id),
              recentQuick,
            )}
            appliedIds={draft.quickTags.map((tag) => tag.id)}
            onToggle={toggleQuick}
            onCreate={createQuickTag}
          />
        )}
        <div className="sort-deck">
          {cards.map((photo) => {
            const onTop = photo.id === state.current?.id
            return (
              <SortCard
                key={photo.id}
                photo={photo}
                onTop={onTop}
                onShown={onShown}
                offset={onTop ? offset : null}
                dragging={dragging}
              >
                {onTop && <Stickers stickers={stickers} />}
              </SortCard>
            )
          })}
        </div>
        {wheel && fan && (
          <>
            {wheel.path.length > 0 ? (
              <button
                type="button"
                className={
                  wheel.active === 'back' ? 'fan-caption can-go-back active' : 'fan-caption can-go-back'
                }
                onClick={() => {
                  playPop(1.6)
                  setWheel(stepInto(wheel, { kind: 'back' }, null))
                }}
                aria-label="Revenir au niveau précédent"
              >
                <span className="fan-back" aria-hidden="true">
                  ‹
                </span>
                {fanCaption}
              </button>
            ) : (
              <p className="fan-caption">{fanCaption}</p>
            )}
            <Fan
              items={fan.items}
              positions={fan.positions}
              anchor={fan.anchor}
              active={typeof wheel.active === 'number' ? wheel.active : null}
              level={`${wheel.path.join('/')}#${wheel.page}`}
              interactive={wheel.mode === 'tap'}
              onPick={tapWheel}
              onClose={() => setWheel(null)}
            />
          </>
        )}
        {combo.count >= 2 && (
          <p key={combo.key} className="combo-badge">
            🔥 Combo ×{combo.count}
          </p>
        )}
        {later > 0 && (
          <p key={later} className="later-toast">
            ⏳ Elle reviendra plus tard
          </p>
        )}
        {lastSubject && (
          <SubjectGauge
            subject={subjects.find((s) => s.id === lastSubject)}
            count={counts[lastSubject] ?? 0}
          />
        )}
        {feedback && (
          <p
            key={feedback.key}
            className="sort-cheer"
            style={{ '--cheer-color': feedback.color } as CSSProperties}
          >
            <span aria-hidden="true">{feedback.emoji}</span> {feedback.text}
          </p>
        )}
        {!state.current && (
          <p className="sort-message">
            {done
              ? 'Bravo, tout est trié ! 🎉'
              : state.error
                ? 'Impossible de charger les photos. Vérifie la connexion.'
                : 'Chargement des photos…'}
          </p>
        )}
      </div>

      {session && isActive(session) && session.done > 0 && (
        <SessionBar kept={session.done - session.rejected} rejected={session.rejected} />
      )}

      {showMetrics && stats && (
        <p className="sort-metrics">
          {stats.shown} photos · médiane {stats.medianMs} ms · p95 {stats.p95Ms} ms · max {stats.maxMs} ms ·
          prêtes {stats.readyRate} %
        </p>
      )}

      <footer className="sort-controls">
        <Hand
          cards={hand}
          chosenIds={chosenIds}
          onToggle={toggle}
          onWheel={(card) => {
            // L'éventail part de la carte 🎯, comme s'il sortait de la main.
            const box = stage.current?.getBoundingClientRect()
            const size = stageBox()
            const thumb = {
              x: card.left + card.width / 2 - (box?.left ?? 0),
              y: card.top + card.height / 2 - (box?.top ?? 0),
            }
            setWheel({
              mode: 'tap',
              path: [],
              page: 0,
              thumb,
              side: fanSide(thumb.x, size.width),
              box: size,
              active: null,
              armedFrom: null,
              at: null,
            })
          }}
        />
        {draft && (
          <div className="sort-chips">
            <SharpnessChip
              value={draft.sharpness ?? DEFAULT_SHARPNESS}
              onCycle={() => {
                unlockAudio()
                playPop(1.4)
                setDraft(cycleSharpness(draft))
              }}
            />
            <UsageChips
              usages={previewUsages(draft)}
              onToggle={(usage) => {
                unlockAudio()
                playPop(1.4)
                // Inversé par rapport à ce qui est affiché (une photo gardée), sans rien décider d'autre.
                const toggled = toggleUsage(
                  { ...draft, love: 3, sharpness: draft.sharpness ?? DEFAULT_SHARPNESS },
                  usage,
                )
                setDraft({ ...draft, usageOverrides: toggled.usageOverrides })
              }}
            />
          </div>
        )}
        <ActionBar disabled={!current} onKeep={() => commit('keep')} onBof={() => commit('bof')} />
        <p className="gesture-help">← écarter · → garder · ↑ Expo · ↓ plus tard · appui long : la roue</p>
      </footer>

      {searching && (
        <SubjectSearch
          subjects={subjects}
          chosenIds={chosenIds}
          onToggle={(subject) => toggle(subject, 'search', null)}
          onCreate={createSubject}
          onClose={() => setSearching(false)}
        />
      )}
      {awaitingCategory && (
        <CategorySheet
          onPick={(category) => {
            const verdict = awaitingCategory
            setAwaitingCategory(null)
            commit(verdict, category)
          }}
          onClose={() => setAwaitingCategory(null)}
        />
      )}
      {zooming && current && <ZoomView photo={current} onClose={() => setZooming(false)} />}
      {showHistory && (
        <HistorySheet history={history} onReopen={reopen} onClose={() => setShowHistory(false)} />
      )}
      {sessionDialog === 'start' && !celebrations[0] && (
        <SessionStart
          lastGoal={lastGoal}
          remaining={state.remaining}
          onStart={(goal) => {
            unlockAudio()
            startSortSession(goal, tokens)
            setSessionDialog(null)
          }}
          onClose={onClose}
        />
      )}
      {sessionDialog === 'end' && session && !celebrations[0] && (
        <SessionEnd
          session={session}
          tokens={tokens}
          subjects={subjects}
          onAgain={() => setSessionDialog('start')}
          onHome={onClose}
        />
      )}
      {celebrations[0] && (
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
  onShown,
  offset,
  dragging,
  children,
}: {
  photo: PhotoCard
  onTop: boolean
  onShown: (photo: PhotoCard) => void
  /** Décalage pendant un glissement, ou l'envol après une décision. */
  offset: { x: number; y: number } | null
  dragging: boolean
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

  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 2
  const style = { '--ratio': ratio } as CSSProperties
  if (onTop && offset && (offset.x !== 0 || offset.y !== 0)) {
    const angle = Math.max(-16, Math.min(16, offset.x / 18))
    style.transform = `translate(${offset.x}px, ${offset.y}px) rotate(${angle}deg)`
    style.transition = dragging ? 'none' : `transform ${FLY_MS}ms ease-in`
  }

  return (
    <div className={onTop ? 'sort-card on-top' : 'sort-card behind'} style={style}>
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

/** Barre de la partie (ticket n°30) : photos écartées à gauche, gardées à droite. */
function SessionBar({ kept, rejected }: { kept: number; rejected: number }) {
  const total = kept + rejected
  return (
    <div className="session-bar" role="img" aria-label={`${kept} gardée(s), ${rejected} écartée(s)`}>
      <span className="session-bar-count rejected">✕ {rejected}</span>
      <span className="session-bar-track">
        <span className="session-bar-rejected" style={{ flexGrow: rejected / total }} />
        <span className="session-bar-kept" style={{ flexGrow: kept / total }} />
      </span>
      <span className="session-bar-count kept">{kept} ✓</span>
    </div>
  )
}

/** Jauge du dernier sujet trié : « 🦁 Lion 7/10 » jusqu'au prochain palier. */
function SubjectGauge({ subject, count }: { subject: SubjectOption | undefined; count: number }) {
  if (!subject || count === 0) return null
  const inLevel = count % PHOTOS_PER_MILESTONE || PHOTOS_PER_MILESTONE
  return (
    <p className="subject-gauge" style={{ '--gauge': inLevel / PHOTOS_PER_MILESTONE } as CSSProperties}>
      {subject.emoji} {subject.label} {inLevel}/{PHOTOS_PER_MILESTONE}
    </p>
  )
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
