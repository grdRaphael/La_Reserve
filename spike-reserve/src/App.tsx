import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react'
import { PhotoQueue, type Photo } from './lib/queue'
import { buildReport, getStats, recordDisplay, startFrameMonitor, watchTransition, type Stats } from './lib/metrics'
import { isSoundEnabled, playFanfare, playPop, playWhoosh, setSoundEnabled, unlockAudio } from './lib/sound'
import { burstFrom, celebrate } from './lib/fireworks'

// Couleurs issues de la première proposition du ticket n°3.
const CATEGORIES = [
  { id: 'animaux', label: 'Animaux', emoji: '🐾', color: '#E9A23B', shortcut: '1' },
  { id: 'paysages', label: 'Paysages', emoji: '🏞️', color: '#4C956C', shortcut: '2' },
  { id: 'humains', label: 'Humains', emoji: '🧑🏾', color: '#E76F51', shortcut: '3' },
  { id: 'autre', label: 'Autre', emoji: '✨', color: '#8D99AE', shortcut: '4' },
] as const

const CHEERS = [
  'Hey, trop bien !',
  'Magnifique !',
  'Bien vu !',
  'Superbe !',
  'Et une de plus !',
  'Quel œil !',
  'Joli !',
  'Ça avance !',
  'Top !',
  'Waouh !',
]

type Pending = { t0: number; wasDecoded: boolean }

export default function App() {
  const queueRef = useRef(new PhotoQueue())
  // Photos en attente d'affichage, pour mesurer le temps entre l'action et l'image à l'écran.
  const pendingRef = useRef(new Map<string, Pending>())
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const comboRef = useRef(0)

  const [started, setStarted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  // La photo suivante est déjà affichée sous la photo courante : elle est prête quand vient son tour.
  const [nextPhoto, setNextPhoto] = useState<Photo | null>(null)
  const [sorted, setSorted] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const [sound, setSound] = useState(isSoundEnabled())
  const [showStats, setShowStats] = useState(false)
  const [stats, setStats] = useState<Stats>(getStats())
  const [report, setReport] = useState<string | null>(null)

  const advance = useCallback(async () => {
    const t0 = performance.now()
    const next = await queueRef.current.next()
    if (next) {
      pendingRef.current.set(next.key, { t0, wasDecoded: queueRef.current.isDecoded(next.key) })
    }
    setPhoto(next)
    setNextPhoto(queueRef.current.peek())
    setRemaining(queueRef.current.remaining)
  }, [])

  const start = useCallback(async () => {
    unlockAudio()
    startFrameMonitor()
    setLoading(true)
    setError(null)
    try {
      await queueRef.current.init()
      await advance()
      setStarted(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [advance])

  /** Appelé quand une photo devient celle du dessus et que son image est prête. */
  const onShown = useCallback((key: string) => {
    const pending = pendingRef.current.get(key)
    if (!pending) return
    pendingRef.current.delete(key)
    // On attend l'image suivante à l'écran (frame) pour mesurer le temps réellement perçu.
    requestAnimationFrame(() => recordDisplay(performance.now() - pending.t0, pending.wasDecoded))
  }, [])

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text })
  }, [])

  const rewardAndNext = useCallback(
    (colors: string[], sourceEl: HTMLElement | null) => {
      watchTransition()
      comboRef.current = Math.min(comboRef.current + 1, 6)
      const count = sorted + 1
      setSorted(count)
      if (count % 10 === 0) {
        celebrate(colors)
        playFanfare()
        showToast(`${count} photos triées ! 🎉`)
      } else {
        burstFrom(sourceEl, colors)
        playPop(1 + comboRef.current * 0.06)
        showToast(CHEERS[Math.floor(Math.random() * CHEERS.length)])
      }
      void advance()
    },
    [advance, showToast, sorted],
  )

  const chooseCategory = useCallback(
    (id: string) => {
      const cat = CATEGORIES.find((c) => c.id === id)
      if (!cat || !photo) return
      rewardAndNext([cat.color, '#ffffff', cat.color], buttonRefs.current[id])
    },
    [photo, rewardAndNext],
  )

  const onSwipe = useCallback(
    (direction: 'keep' | 'drop') => {
      if (direction === 'drop') {
        watchTransition()
        comboRef.current = 0
        playWhoosh()
        void advance()
      } else {
        rewardAndNext(['#F2A93B', '#ffffff', '#4C956C'], null)
      }
    },
    [advance, rewardAndNext],
  )

  // Raccourcis clavier (version ordinateur) : 1-4 catégories, flèches pour garder / jeter.
  useEffect(() => {
    if (!started) return
    const onKey = (e: KeyboardEvent) => {
      const cat = CATEGORIES.find((c) => c.shortcut === e.key)
      if (cat) chooseCategory(cat.id)
      else if (e.key === 'ArrowRight') onSwipe('keep')
      else if (e.key === 'ArrowLeft') onSwipe('drop')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [started, chooseCategory, onSwipe])

  useEffect(() => {
    if (!showStats) return
    const id = setInterval(() => setStats(getStats()), 500)
    return () => clearInterval(id)
  }, [showStats])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 900)
    return () => clearTimeout(id)
  }, [toast])

  if (!started) {
    return (
      <main className="start">
        <div className="start-logo">🦁</div>
        <h1>Réserve</h1>
        <p className="start-sub">Prototype de test (spike)</p>
        <button className="start-button" onClick={start} disabled={loading}>
          {loading ? 'Chargement…' : 'Commencer'}
        </button>
        {error && (
          <p className="error">
            Impossible de charger les photos ({error}). Les photos de test ont-elles été envoyées ?
          </p>
        )}
      </main>
    )
  }

  return (
    <main className="app">
      <header className="topbar">
        <div className="counter">
          <strong>{sorted}</strong> triées · {remaining.toLocaleString('fr-FR')} restantes
        </div>
        <div className="topbar-actions">
          <button
            className="icon-button"
            aria-label={sound ? 'Couper le son' : 'Activer le son'}
            onClick={() => {
              setSoundEnabled(!sound)
              setSound(!sound)
            }}
          >
            {sound ? '🔊' : '🔇'}
          </button>
          <button className="icon-button" aria-label="Mesures" onClick={() => setShowStats((s) => !s)}>
            📊
          </button>
        </div>
      </header>

      <div className="progress" aria-label={`${sorted % 10} sur 10`}>
        <motion.div
          className="progress-fill"
          animate={{ width: `${((sorted % 10) / 10) * 100}%` }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        />
        <span className="progress-label">{sorted % 10}/10</span>
      </div>

      <section className="stage">
        <AnimatePresence mode="popLayout">
          {photo ? (
            [nextPhoto, photo]
              .filter((p): p is Photo => p !== null)
              .map((p) => (
                <SwipeCard key={p.key} photo={p} isTop={p.key === photo.key} onShown={onShown} onSwipe={onSwipe} />
              ))
          ) : (
            <motion.p key="done" className="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              Toutes les photos sont triées 🎉
            </motion.p>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              className="toast"
              initial={{ opacity: 0, y: 12, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <nav className="categories">
        {CATEGORIES.map((cat) => (
          <motion.button
            key={cat.id}
            ref={(el) => {
              buttonRefs.current[cat.id] = el
            }}
            className="category"
            aria-label={cat.label}
            style={{ '--cat': cat.color } as CSSProperties}
            whileTap={{ scale: 0.88 }}
            transition={{ type: 'spring', stiffness: 600, damping: 18 }}
            onClick={() => chooseCategory(cat.id)}
            disabled={!photo}
          >
            <span className="category-emoji">{cat.emoji}</span>
            <span>{cat.label}</span>
            <kbd>{cat.shortcut}</kbd>
          </motion.button>
        ))}
      </nav>
      <p className="hint">← glisser pour écarter · glisser pour garder →</p>

      {showStats && (
        <aside className="stats">
          <h2>Mesures</h2>
          <dl>
            <dt>Photos affichées</dt>
            <dd>{stats.shown}</dd>
            <dt>Affichage (dernière / médiane / p95 / max)</dt>
            <dd>
              {fmt(stats.displayMs.last)} / {fmt(stats.displayMs.median)} / {fmt(stats.displayMs.p95)} /{' '}
              {fmt(stats.displayMs.max)}
            </dd>
            <dt>Photos déjà préchargées</dt>
            <dd>{stats.preloadHitRate === null ? '—' : `${stats.preloadHitRate} %`}</dd>
            <dt>API (dernière / médiane)</dt>
            <dd>
              {fmt(stats.apiMs.last)} / {fmt(stats.apiMs.median)}
            </dd>
            <dt>Pire image après une action (dernière / médiane / max)</dt>
            <dd>
              {fmt(stats.worstFrameMs.last)} / {fmt(stats.worstFrameMs.median)} / {fmt(stats.worstFrameMs.max)}
            </dd>
            <dt>Images par seconde</dt>
            <dd>{stats.fpsNow}</dd>
          </dl>
          <p className="stats-note">Fluide = pire image sous ~33 ms (30 images/s). Idéal : sous 17 ms.</p>
          <button
            className="stats-copy"
            onClick={async () => {
              const text = buildReport()
              try {
                await navigator.clipboard.writeText(text)
                showToast('Mesures copiées 📋')
              } catch {
                setReport(text)
              }
            }}
          >
            Copier les mesures
          </button>
          {report && <textarea className="stats-report" readOnly value={report} />}
        </aside>
      )}
    </main>
  )
}

function fmt(ms: number | null) {
  return ms === null ? '—' : `${ms} ms`
}

function SwipeCard({
  photo,
  isTop,
  onShown,
  onSwipe,
}: {
  photo: Photo
  isTop: boolean
  onShown: (key: string) => void
  onSwipe: (direction: 'keep' | 'drop') => void
}) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-300, 300], [-10, 10])
  const keepOpacity = useTransform(x, [30, 140], [0, 1])
  const dropOpacity = useTransform(x, [-140, -30], [1, 0])
  const leaving = useRef(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)

  // Quand la carte passe au-dessus et que son image est prête, on signale l'affichage.
  useEffect(() => {
    const img = imgRef.current
    if (isTop && (loaded || (img?.complete && img.naturalWidth > 0))) onShown(photo.key)
  }, [isTop, loaded, onShown, photo.key])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (leaving.current) return
    const goRight = info.offset.x > 110 || info.velocity.x > 650
    const goLeft = info.offset.x < -110 || info.velocity.x < -650
    if (goRight || goLeft) {
      leaving.current = true
      const target = (goRight ? 1 : -1) * window.innerWidth * 1.2
      void animate(x, target, { duration: 0.22, ease: 'easeIn' })
      onSwipe(goRight ? 'keep' : 'drop')
    } else {
      void animate(x, 0, { type: 'spring', stiffness: 500, damping: 32 })
    }
  }

  return (
    <motion.div
      className={isTop ? 'card card-top' : 'card card-under'}
      style={{ x, rotate }}
      drag={isTop ? 'x' : false}
      dragMomentum={false}
      onDragEnd={onDragEnd}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={isTop ? { opacity: 1, scale: 1, filter: 'brightness(1)' } : { opacity: 1, scale: 0.94, filter: 'brightness(0.55)' }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      aria-hidden={!isTop}
    >
      <img
        ref={imgRef}
        src={photo.url}
        alt=""
        draggable={false}
        decoding="async"
        onLoad={() => setLoaded(true)}
      />
      {isTop && (
        <>
          <motion.span className="stamp stamp-keep" style={{ opacity: keepOpacity }}>
            GARDER
          </motion.span>
          <motion.span className="stamp stamp-drop" style={{ opacity: dropOpacity }}>
            ÉCARTER
          </motion.span>
        </>
      )}
    </motion.div>
  )
}
