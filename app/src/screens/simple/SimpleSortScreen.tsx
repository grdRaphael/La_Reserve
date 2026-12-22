import { type CSSProperties, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { Milestone } from '../../../shared/api'
import { CATEGORIES, type CategoryId } from '../../../shared/catalog'
import { aiFor, requestAi, useAiStore } from '../../lib/aiStore'
import { createTag } from '../../lib/api'
import { REFUGE_LILAC, useExperiment } from '../../lib/experiments'
import type { HistoryEntry } from '../../lib/history'
import {
  categoryOf,
  decide,
  gesturesForDraft,
  LOVE_LEVELS,
  newDraft,
  rejectGestures,
} from '../../lib/sortFlow'
import { onServerResponse, record } from '../../lib/sortSession'
import { type SubjectOption, suggestSubjects } from '../../lib/subjectSuggestions'
import { useAiMode } from '../../lib/useAiMode'
import { useHistory } from '../../lib/useHistory'
import { usePageColor, useTopColor } from '../../lib/usePageColor'
import { usePhotoQueue } from '../../lib/usePhotoQueue'
import { useSortSession } from '../../lib/useSortSession'
import { useSubjects } from '../../lib/useSubjects'
import { Emoji } from '../../ui/Emoji'
import { GearIcon } from '../settings/SettingsIcons'
import { SettingsPage, type SettingsTarget } from '../settings/SettingsPage'
import { CategorySheet } from '../sort/CategorySheet'
import { Celebration } from '../sort/Celebration'
import { SubjectSearch } from '../sort/SubjectSearch'
import { ZoomView } from '../sort/ZoomView'
import './simple.css'

/** Part de la largeur de la photo à glisser pour décider (comme le prototype). */
const DECIDE_AT = 0.21
/** Dossiers dans l'éventail : les mieux placés pour cette photo, puis « Autre… ». */
const FAN_SIZE = 5

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Le tri en deux temps (expérimentation du 18/12, d'après le prototype « Tri-simple » de Codex).
 * 1. Décider : glisser à gauche ou toucher « Écarter », glisser à droite ou toucher « Garder ».
 * 2. Ranger : la photo gardée reste à l'écran, les dossiers s'ouvrent en éventail ; un dossier
 *    touché range la photo, et la suivante arrive.
 *
 * Tout passe par les mêmes rouages que le tri actuel : les gestes partent dans la boîte d'envoi
 * (même sans réseau), « Annuler » rouvre la dernière photo, le tri reprend où il s'était arrêté,
 * et les paliers donnent leurs jetons. Rien du prototype (photos, compteurs) n'est repris.
 */
export default function SimpleSortScreen({
  onClose,
  onOpen,
}: {
  onClose: () => void
  onOpen: (target: SettingsTarget) => void
}) {
  const { queue, state } = usePhotoQueue()
  const { subjects, counts, recent, remember, subjectsOfBurst, addSubject, tokens, applyServer } =
    useSubjects()
  const { history, add: addToHistory, remove: removeFromHistory } = useHistory()
  const { count: countInSession, uncount } = useSortSession()
  const aiMode = useAiMode()
  useAiStore()
  const refuge = useExperiment('refuge')
  usePageColor(refuge ? REFUGE_LILAC : '#5b4b9a')
  useTopColor(refuge ? REFUGE_LILAC : '#5b4b9a')

  const current = state.current
  /** Étape 2 : la photo est gardée, on attend son dossier. */
  const [keeping, setKeeping] = useState(false)
  /** Waouh, posé d'un tap pendant le rangement (sinon : une photo gardée, « Belle »). */
  const [loved, setLoved] = useState(false)
  const [drag, setDrag] = useState(0)
  const [busy, setBusy] = useState(false)
  const [searching, setSearching] = useState(false)
  const [awaitingCategory, setAwaitingCategory] = useState<string | null>(null)
  const [zooming, setZooming] = useState(false)
  const [settings, setSettings] = useState(false)
  const [notice, setNotice] = useState('')
  const [celebrations, setCelebrations] = useState<Milestone[]>([])
  const card = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; id: number } | null>(null)

  useEffect(
    () =>
      onServerResponse((response) => {
        applyServer(response)
        if (response.milestones.length > 0) setCelebrations((queued) => [...queued, ...response.milestones])
      }),
    [applyServer],
  )

  useEffect(() => {
    if (aiMode !== 'off') void requestAi([current, state.next])
  }, [aiMode, current, state.next])

  // Nouvelle photo : on repart de la première étape.
  // biome-ignore lint/correctness/useExhaustiveDependencies: réinitialiser à chaque photo
  useEffect(() => {
    setKeeping(false)
    setLoved(false)
    setDrag(0)
  }, [current?.id])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 1600)
    return () => clearTimeout(timer)
  }, [notice])

  /** Les dossiers proposés pour cette photo : dossier d'origine, rafale, IA, récents, plus utilisés. */
  const ai = aiMode === 'off' ? null : aiFor(current)
  const fan: SubjectOption[] = current
    ? suggestSubjects({
        category: null,
        subjects,
        fromFolder: current.suggestions.map((s) => s.tagId),
        fromAi: (ai?.suggestions ?? []).slice(0, 2).map((entry) => entry.tagId),
        aiLeader: ai?.confident ?? null,
        fromBurst: subjectsOfBurst(current.burstId),
        recent,
        counts,
        limit: FAN_SIZE,
      })
    : []

  const reject = useCallback(() => {
    const photo = queue.getState().current
    if (!photo) return
    for (const item of rejectGestures(photo.id)) record(item)
    const sessionPhoto = { rejected: true, love: null, subjectIds: [] }
    addToHistory({ photo, emoji: '🗑️', summary: 'Écartée', at: Date.now(), session: sessionPhoto })
    countInSession(sessionPhoto)
    queue.complete()
    setNotice('Photo écartée')
  }, [queue, addToHistory, countInSession])

  /** Range la photo gardée dans un dossier (la catégorie vient du dossier, sinon on la demande). */
  const file = useCallback(
    (subjectId: string, chosenCategory?: CategoryId) => {
      const photo = queue.getState().current
      if (!photo) return
      const draft = {
        ...newDraft(photo.id, photo),
        subjects: [{ id: subjectId, via: 'suggestion' as const }],
      }
      const decided = decide(draft, loved ? 'love' : 'keep', chosenCategory ?? categoryOf(draft, subjects))
      if (!decided) {
        setAwaitingCategory(subjectId)
        return
      }
      for (const item of gesturesForDraft(decided)) record(item)
      remember([subjectId], photo.burstId)
      const subject = subjects.find((s) => s.id === subjectId)
      const category = CATEGORIES.find((c) => c.id === decided.category)
      const love = LOVE_LEVELS.find((level) => level.value === decided.love)
      const sessionPhoto = { rejected: false, love: decided.love, subjectIds: [subjectId] }
      addToHistory({
        photo,
        emoji: subject?.emoji ?? category?.emoji ?? '📷',
        summary: [subject?.label ?? category?.label, love?.label].filter(Boolean).join(' · '),
        at: Date.now(),
        session: sessionPhoto,
      })
      countInSession(sessionPhoto)
      queue.complete()
      setNotice(`Rangée dans ${subject?.label ?? 'le dossier'}`)
    },
    [queue, loved, subjects, remember, addToHistory, countInSession],
  )

  /** Écarter ou Garder, avec le même envol que le glissement. */
  const slide = useCallback(
    async (direction: -1 | 1) => {
      if (busy || keeping || !current) return
      const element = card.current
      if (element && !reducedMotion()) {
        setBusy(true)
        const from = element.style.transform || 'translateX(0)'
        const flight = element.animate(
          [
            { transform: from },
            { transform: `translateX(${direction * 130}%) rotate(${direction * 14}deg)`, opacity: 0 },
          ],
          { duration: 210, easing: 'ease-in', fill: 'forwards' },
        )
        await flight.finished.catch(() => {})
        flight.cancel()
        setBusy(false)
      }
      setDrag(0)
      if (direction < 0) reject()
      else setKeeping(true)
    },
    [busy, keeping, current, reject],
  )

  /** Annuler : pendant le rangement, revenir au choix ; sinon, rouvrir la dernière photo. */
  const undo = useCallback(() => {
    if (keeping) {
      setKeeping(false)
      setLoved(false)
      return
    }
    const last: HistoryEntry | undefined = history[0]
    if (!last) return
    record({ type: 'photo.reset', photoId: last.photo.id })
    removeFromHistory(last.photo.id)
    if (last.session) uncount(last.session)
    queue.reopen(last.photo)
    setNotice('Photo revenue')
  }, [keeping, history, removeFromHistory, uncount, queue])

  const createSubject = useCallback(
    async (label: string) => {
      try {
        const { tag } = await createTag({ label, kind: 'subject', category: 'animals' })
        addSubject(tag)
        setSearching(false)
        file(tag.id)
      } catch {
        window.alert('Impossible de créer ce dossier pour le moment. Vérifie la connexion.')
      }
    },
    [addSubject, file],
  )

  // Clavier (ordinateur) : ← écarter, → garder, Échap revient en arrière.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (searching || awaitingCategory || zooming || settings || celebrations[0]) return
      if (event.key === 'ArrowLeft') void slide(-1)
      else if (event.key === 'ArrowRight') void slide(1)
      else if (event.key === 'Escape') {
        if (keeping) undo()
        else onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searching, awaitingCategory, zooming, settings, celebrations, keeping, slide, undo, onClose])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (keeping || busy || !event.isPrimary) return
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { x: event.clientX, id: event.pointerId }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (start.current?.id === event.pointerId) setDrag(event.clientX - start.current.x)
  }
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (start.current?.id !== event.pointerId) return
    const moved = event.clientX - start.current.x
    start.current = null
    const width = card.current?.offsetWidth ?? 300
    if (event.type === 'pointerup' && Math.abs(moved) > width * DECIDE_AT) void slide(moved < 0 ? -1 : 1)
    else if (event.type === 'pointerup' && Math.abs(moved) < 6) setZooming(true)
    else setDrag(0)
  }

  const done = !current && !state.loading && !state.error && state.remaining === 0
  const offline = !current && state.error !== null
  const mark = Math.abs(drag) >= 20 ? (drag < 0 ? 'drop' : 'keep') : null

  return (
    <main className="simple" data-reserve="jeu">
      <header className="simple-bar">
        <button type="button" className="simple-round" onClick={onClose} aria-label="Retour à l'accueil">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <div className="simple-title">
          <h1>
            {done
              ? 'Tri terminé'
              : offline
                ? 'Pas de connexion'
                : `${state.remaining} photo${state.remaining > 1 ? 's' : ''} à trier`}
          </h1>
          <p>Tri simplifié</p>
        </div>
        <span className="simple-tokens">
          <span aria-hidden="true">🪙</span> {tokens}
          <span className="sr-only"> jetons</span>
        </span>
        <button
          type="button"
          className="simple-round"
          onClick={() => setSettings(true)}
          aria-label="Réglages"
        >
          <GearIcon size={22} />
        </button>
      </header>

      {done ? (
        <section className="simple-end">
          <p className="simple-end-emoji" aria-hidden="true">
            🎉
          </p>
          <h2>Plus aucune photo à trier</h2>
          <button type="button" className="simple-primary" onClick={onClose}>
            Revenir à l'accueil
          </button>
          <button type="button" className="simple-pill" onClick={() => onOpen('gallery')}>
            Mes dossiers
          </button>
        </section>
      ) : (
        <>
          <div className="simple-deck">
            {current && (
              <div
                key={current.id}
                ref={card}
                className={keeping ? 'simple-card is-kept' : 'simple-card'}
                style={
                  {
                    transform: drag ? `translateX(${drag}px) rotate(${drag * 0.072}deg)` : undefined,
                    '--ratio': `${current.width || 4} / ${current.height || 3}`,
                  } as CSSProperties
                }
                role="img"
                aria-label="Photo à trier, touche pour l'agrandir"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
              >
                <img src={current.displayUrl} alt="" draggable={false} />
                {mark && (
                  <strong className={`simple-mark is-${mark}`}>
                    {mark === 'drop' ? 'Écarter' : 'Garder'}
                  </strong>
                )}
                {keeping && loved && (
                  <span className="simple-loved" aria-hidden="true">
                    ★
                  </span>
                )}
              </div>
            )}
            {!current && (
              <p className="simple-message" role="status">
                {offline
                  ? 'Impossible de charger les photos. Elles arriveront dès que la connexion revient.'
                  : 'Chargement des photos…'}
              </p>
            )}
          </div>

          <footer className="simple-choices">
            {keeping ? (
              <>
                <p className="simple-hint">Dans quel dossier ?</p>
                <div className="simple-fan">
                  {fan.map((subject, index) => (
                    <button
                      key={subject.id}
                      type="button"
                      className="simple-folder"
                      style={
                        {
                          '--folder': subject.color ?? '#8D99AE',
                          '--tilt': `${(index - (fan.length - 1) / 2) * 3.2}deg`,
                          '--drop': `${Math.abs(index - (fan.length - 1) / 2) * 4}px`,
                        } as CSSProperties
                      }
                      onClick={() => file(subject.id)}
                    >
                      <span className="simple-folder-art" aria-hidden="true">
                        <Emoji char={subject.emoji ?? '🏷️'} />
                      </span>
                      <span className="simple-folder-name">{subject.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="simple-folder is-more"
                    style={{ '--tilt': '0deg', '--drop': '0px' } as CSSProperties}
                    onClick={() => setSearching(true)}
                  >
                    <span className="simple-folder-art" aria-hidden="true">
                      ＋
                    </span>
                    <span className="simple-folder-name">Autre</span>
                  </button>
                </div>
                <div className="simple-row is-small">
                  <button type="button" className="simple-pill is-undo" onClick={undo}>
                    ↶ Revenir
                  </button>
                  <button
                    type="button"
                    className={loved ? 'simple-pill is-waouh is-on' : 'simple-pill is-waouh'}
                    aria-pressed={loved}
                    onClick={() => setLoved((on) => !on)}
                  >
                    ★ Waouh
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="simple-hint">Glisse à gauche ou à droite, ou touche un bouton</p>
                <div className="simple-row">
                  <button type="button" className="simple-pill is-drop" onClick={() => void slide(-1)}>
                    ✕ Écarter
                  </button>
                  <button type="button" className="simple-pill is-keep" onClick={() => void slide(1)}>
                    ✓ Garder
                  </button>
                </div>
                <button
                  type="button"
                  className="simple-undo"
                  onClick={undo}
                  disabled={history.length === 0}
                  aria-label="Annuler la dernière photo"
                >
                  ↶ Annuler
                </button>
              </>
            )}
          </footer>
        </>
      )}

      <p className="simple-notice" role="status">
        {notice}
      </p>

      {searching && (
        <SubjectSearch
          subjects={subjects}
          chosenIds={new Set()}
          onToggle={(subject) => {
            setSearching(false)
            file(subject.id)
          }}
          onCreate={createSubject}
          onClose={() => setSearching(false)}
        />
      )}
      {awaitingCategory && (
        <CategorySheet
          onPick={(category) => {
            const subjectId = awaitingCategory
            setAwaitingCategory(null)
            file(subjectId, category)
          }}
          onClose={() => setAwaitingCategory(null)}
        />
      )}
      {zooming && current && <ZoomView photo={current} onClose={() => setZooming(false)} />}
      {settings && <SettingsPage onClose={() => setSettings(false)} onOpen={onOpen} />}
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
