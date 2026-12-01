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
  type Draft,
  gesturesForDraft,
  isRated,
  LOVE_LEVELS,
  newDraft,
  nextCheer,
  nextStep,
  previousStep,
  rejectGestures,
  type Step,
  toggleQuickTag,
  toggleSubject,
  toggleUsage,
  usagesOf,
} from '../lib/sortFlow'
import { onServerResponse, outbox, record } from '../lib/sortSession'
import { playPop, playWhoosh, unlockAudio, vibrate } from '../lib/sound'
import { type SubjectOption, suggestSubjects } from '../lib/subjectSuggestions'
import { isRejectSwipe, REJECT_DISTANCE, swipeOffset } from '../lib/swipe'
import { useHistory } from '../lib/useHistory'
import { usePhotoQueue } from '../lib/usePhotoQueue'
import { useSortSession } from '../lib/useSortSession'
import { useSubjects } from '../lib/useSubjects'
import { CategoryStep } from './sort/CategoryStep'
import { Celebration } from './sort/Celebration'
import { HistorySheet } from './sort/HistorySheet'
import { CloseIcon, HistoryIcon, TrashIcon, UndoIcon } from './sort/Icons'
import { QuickTags } from './sort/QuickTags'
import { RatingStep } from './sort/RatingStep'
import { SessionEnd, SessionStart } from './sort/SessionDialogs'
import { SubjectStep } from './sort/SubjectStep'
import { UsageChips } from './sort/UsageChips'
import { ZoomView } from './sort/ZoomView'

const showMetrics = new URLSearchParams(window.location.search).has('mesures')

type Feedback = { key: number; emoji: string; text: string; color: string }

/**
 * Écran de tri. Les photos arrivent dans l'ordre tiré au hasard à l'import, jamais deux
 * fois, jamais deux photos d'une même rafale à la suite (ticket n°16). Pour chaque photo,
 * les étapes s'enchaînent : catégorie (n°17), sujet (n°18), appréciation et usages (n°19, n°20). Rien n'est enregistré avant
 * la fin de la photo ; tout part alors dans la boîte d'envoi, même sans réseau.
 *
 * Pile de cartes (leçon du spike) : la photo suivante est déjà affichée sous la photo
 * courante. Au passage, l'élément de la suivante devient la photo du dessus, sans recharger.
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
  const [step, setStep] = useState<Step>('category')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [zooming, setZooming] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  /** Glissement vers le bas en cours (ticket n°24) : décalage de la photo, en pixels. */
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const dragStart = useRef<{ x: number; y: number } | null>(null)
  const { history, add: addToHistory, remove: removeFromHistory } = useHistory()
  const finishing = useRef<ReturnType<typeof setTimeout> | null>(null)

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

  // Nouvelle photo : on repart de l'étape 1 avec une fiche vierge.
  if (current && draft?.photoId !== current.id) {
    // Reprise exacte (ticket n°29) : si l'app a été fermée en plein milieu de cette photo,
    // on retrouve l'étape et les choix déjà faits.
    const saved = readSavedDraft()
    if (saved?.draft.photoId === current.id) {
      setDraft(saved.draft)
      setStep(saved.step)
    } else {
      setDraft(newDraft(current.id, { width: current.width, height: current.height }))
      setStep('category')
    }
    setZooming(false)
    setDragY(0)
  }

  // Chaque choix est gardé sur le téléphone tant que la photo n'est pas terminée.
  useEffect(() => {
    if (draft) saveDraft({ draft, step })
  }, [draft, step])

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

  /** Photo suivante, en notant le temps d'affichage (avec « ?mesures »). */
  const moveOn = useCallback(() => {
    const upcoming = queue.getState().next
    if (upcoming) {
      pending.current = { id: upcoming.id, startedAt: performance.now(), wasReady: queue.isReady(upcoming) }
    }
    queue.complete()
  }, [queue])

  /** La photo est entièrement triée : on enregistre tout, puis on passe à la suivante. */
  const finish = useCallback(
    (finished: Draft) => {
      for (const gesture of gesturesForDraft(finished)) record(gesture)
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

  /** Passe à l'étape suivante, ou termine la photo s'il n'y en a plus. */
  const advance = useCallback(
    (updated: Draft) => {
      const following = nextStep(step, updated.category)
      if (following === 'done') finish(updated)
      else setStep(following)
    },
    [step, finish],
  )

  const pickCategory = useCallback(
    (category: CategoryId, button: HTMLElement | null) => {
      if (!draft) return
      unlockAudio()
      const info = CATEGORIES.find((c) => c.id === category)
      playPop(1 + Math.random() * 0.25)
      vibrate()
      cheer(info?.emoji ?? '✨', info?.color ?? '#F2A93B')
      spring(button)
      button?.blur()
      const updated = { ...draft, category, subjects: [] }
      setDraft(updated)
      advance(updated)
    },
    [draft, advance, cheer],
  )

  const toggle = useCallback(
    (subject: SubjectOption, via: ChosenSubject['via'], button: HTMLElement | null) => {
      if (!draft) return
      unlockAudio()
      const wasChosen = draft.subjects.some((chosen) => chosen.id === subject.id)
      if (!wasChosen) {
        playPop(1.2 + Math.random() * 0.3)
        vibrate()
        // Plusieurs sujets : leurs couleurs se mélangent dans le feu d'artifice (ticket n°26).
        const chosen = [...draft.subjects.map((c) => subjects.find((s) => s.id === c.id)), subject].filter(
          (item) => item !== undefined,
        )
        burstFrom(button, mixedColors(chosen))
        spring(button)
        cheer(subject.emoji ?? '✨', subject.color ?? '#F2A93B')
      }
      setDraft(toggleSubject(draft, { id: subject.id, via }))
    },
    [draft, cheer, subjects],
  )

  /** « Autre… » ne trouve pas le sujet : on le crée dans la catégorie choisie, et on le pose. */
  const createSubject = useCallback(
    async (label: string) => {
      if (!draft?.category) return
      try {
        const { tag } = await createTag({ label, kind: 'subject', category: draft.category })
        addSubject(tag)
        toggle(tag, 'search', null)
      } catch {
        window.alert('Impossible de créer ce sujet pour le moment. Vérifie la connexion.')
      }
    },
    [draft, addSubject, toggle],
  )

  /** Tag rapide posé ou retiré, à n'importe quelle étape (ticket n°23). */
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

  const nextFromSubjects = useCallback(() => {
    if (draft) advance(draft)
  }, [draft, advance])

  /** Un axe de l'appréciation choisi ; les deux choisis, la photo est terminée. */
  const rate = useCallback(
    (patch: Pick<Partial<Draft>, 'love' | 'sharpness'>, button: HTMLElement | null = null) => {
      if (!draft) return
      unlockAudio()
      playPop(0.9 + Math.random() * 0.2)
      vibrate()
      spring(button)
      if (patch.love === 4) {
        // « Waouh » : grand feu d'artifice aux couleurs de la photo (ticket n°26).
        const colors = mixedColors(
          draft.subjects.map((c) => subjects.find((s) => s.id === c.id)).filter((item) => item !== undefined),
        )
        const category = CATEGORIES.find((c) => c.id === draft.category)
        burstFrom(button, colors.length > 0 ? colors : [category?.color ?? '#FF8FAB', '#FF8FAB'], true)
      }
      const updated = { ...draft, ...patch }
      setDraft(updated)
      if (finishing.current) clearTimeout(finishing.current)
      finishing.current = null
      if (isRated(updated)) {
        if ((patch.love ?? 0) === 4) cheer('😍', '#FF8FAB')
        // Un court instant pour voir son choix, puis photo suivante.
        finishing.current = setTimeout(() => {
          finishing.current = null
          finish(updated)
        }, 250)
      }
    },
    [draft, finish, cheer, subjects],
  )

  useEffect(
    () => () => {
      if (finishing.current) clearTimeout(finishing.current)
    },
    [],
  )

  const back = useCallback(() => {
    const previous = previousStep(step, draft?.category ?? null)
    if (previous) setStep(previous)
  }, [step, draft])

  const reject = useCallback(() => {
    const photo = queue.getState().current
    if (!photo) return
    unlockAudio()
    playWhoosh()
    for (const gesture of rejectGestures(photo.id)) record(gesture)
    const sessionPhoto = { rejected: true, love: null, subjectIds: [] }
    addToHistory({ photo, emoji: '🗑️', summary: 'Écartée', at: Date.now(), session: sessionPhoto })
    countInSession(sessionPhoto)
    moveOn()
  }, [queue, moveOn, addToHistory, countInSession])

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

  /** Glisser la photo vers le bas pour l'écarter (ticket n°24). */
  const swipeHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!queue.getState().current) return
      dragStart.current = { x: event.clientX, y: event.clientY }
      setDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const start = dragStart.current
      if (start) setDragY(swipeOffset(event.clientX - start.x, event.clientY - start.y))
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      const start = dragStart.current
      dragStart.current = null
      setDragging(false)
      if (start && isRejectSwipe(event.clientX - start.x, event.clientY - start.y)) {
        // La photo file vers le bas, puis la suivante apparaît.
        setDragY(window.innerHeight)
        setTimeout(reject, 180)
      } else {
        setDragY(0)
      }
    },
    onPointerCancel: () => {
      dragStart.current = null
      setDragging(false)
      setDragY(0)
    },
  }

  /** Annuler : la dernière photo triée ou écartée revient à l'écran. */
  const undo = useCallback(() => {
    const last = history[0]
    if (last) reopen(last)
  }, [history, reopen])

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
      // Au clavier (ordinateur) : 1 à 6 pour la catégorie, ← ou Retour arrière pour écarter.
      const category = CATEGORIES[Number(event.key) - 1]
      if (step === 'category' && category && /^[1-9]$/.test(event.key)) {
        event.preventDefault()
        pickCategory(category.id, null)
      } else if (step === 'rating' && /^[1-4]$/.test(event.key)) {
        // 1 à 4 : Waouh, Belle, Bof, Nulle.
        event.preventDefault()
        rate({ love: 5 - Number(event.key) })
      } else if (step === 'rating' && /^[7-9]$/.test(event.key)) {
        // 7 à 9 : Nette, Légèrement floue, Floue.
        event.preventDefault()
        rate({ sharpness: 10 - Number(event.key) })
      } else if (step === 'subject' && event.key === 'Enter') {
        event.preventDefault()
        nextFromSubjects()
      } else if (event.key === 'ArrowLeft' || event.key === 'Backspace') {
        event.preventDefault()
        reject()
      } else if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, pickCategory, nextFromSubjects, rate, reject, undo, onClose])

  const cards = [state.current, state.next].filter((photo): photo is PhotoCard => photo !== null)
  const done = !state.current && !state.loading && !state.error && state.remaining === 0

  const suggestions =
    draft?.category && current
      ? suggestSubjects({
          category: draft.category,
          subjects,
          fromFolder: current.suggestions.map((s) => s.tagId),
          fromBurst: subjectsOfBurst(current.burstId),
          recent,
          counts,
        })
      : []

  return (
    <main
      className={dragY > 0 ? 'sort swiping' : 'sort'}
      style={
        {
          '--ambient': ambientCss(ambient),
          '--swipe': Math.min(1, dragY / REJECT_DISTANCE),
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

      <div className="sort-stage" {...swipeHandlers}>
        {dragY > 0 && (
          <p className="swipe-hint" aria-hidden="true">
            <TrashIcon size={56} />
            <span>ÉCARTER</span>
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
          {cards.map((photo) => (
            <SortCard
              key={photo.id}
              photo={photo}
              onTop={photo.id === state.current?.id}
              onShown={onShown}
              offset={photo.id === state.current?.id ? dragY : 0}
              dragging={dragging}
            />
          ))}
        </div>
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

      <footer className="sort-step">
        {step === 'category' && <CategoryStep disabled={!current} onPick={pickCategory} onReject={reject} />}
        {step === 'subject' && draft && (
          <SubjectStep
            suggestions={suggestions}
            allSubjects={subjects}
            chosen={draft.subjects}
            onToggle={toggle}
            onCreate={createSubject}
            onNext={nextFromSubjects}
            onBack={back}
          />
        )}
        {step === 'rating' && draft && (
          <RatingStep
            love={draft.love}
            sharpness={draft.sharpness}
            onLove={(love, button) => rate({ love }, button)}
            onSharpness={(sharpness, button) => rate({ sharpness }, button)}
            onZoom={() => setZooming(true)}
            onBack={back}
            backLabel={previousStep('rating', draft.category) === 'subject' ? 'Sujet' : 'Catégorie'}
          >
            <UsageChips
              usages={usagesOf(draft)}
              onToggle={(usage) => {
                unlockAudio()
                playPop(1.4)
                setDraft(toggleUsage(draft, usage))
              }}
            />
          </RatingStep>
        )}
      </footer>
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
}: {
  photo: PhotoCard
  onTop: boolean
  onShown: (photo: PhotoCard) => void
  /** Décalage vers le bas pendant un glissement (ticket n°24). */
  offset: number
  dragging: boolean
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
  if (onTop && offset > 0) {
    style.transform = `translateY(${offset}px) rotate(${Math.min(offset / 30, 8)}deg) scale(${Math.max(0.9, 1 - offset / 2000)})`
    style.opacity = Math.max(0.8, 1 - offset / 1500)
    style.transition = dragging ? 'none' : 'transform 200ms ease-in, opacity 200ms ease-in'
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

type SavedDraft = { draft: Draft; step: Step }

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
    // stockage indisponible : la photo en cours repartira de l'étape 1
  }
}
