import { useCallback, useEffect, useRef, useState } from 'react'
import type { PhotoCard } from '../../../shared/api'
import { useTopShade } from '../../lib/usePageColor'
import { FullHeart } from '../../ui/LoveFlask'
import { type UsageTile, UsageTiles } from './UsageTiles'

export type WowChoice = 'insta' | 'both' | 'expo' | 'none'

/** Dans l'ordre des anciens gestes : Insta à gauche, Expo à droite, les deux au milieu. */
const CHOICES: { id: Exclude<WowChoice, 'none'>; label: string; tiles: UsageTile[] }[] = [
  { id: 'insta', label: 'Insta', tiles: ['insta'] },
  { id: 'both', label: 'Les deux', tiles: ['insta', 'expo'] },
  { id: 'expo', label: 'Expo', tiles: ['expo'] },
]
const KEYS: Record<string, WowChoice> = {
  ArrowLeft: 'insta',
  i: 'insta',
  ArrowUp: 'both',
  ArrowRight: 'expo',
  e: 'expo',
  Escape: 'none',
}

/** Le toucher qui finit le glissement ne doit rien choisir. */
const GUARD_MS = 250
/** Le temps de voir la case choisie. */
const LEAVE_MS = 260

/**
 * Après un « Waouh » vers le haut (demande du 22/12) : la photo, son cœur, et trois cases. La photo
 * est déjà rangée ; toucher à côté la laisse simplement dans « Waouh ».
 */
export function WowPicker({
  photo,
  onChoose,
  onClose,
}: {
  photo: PhotoCard
  onChoose: (choice: WowChoice) => void
  onClose: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [openedAt] = useState(() => performance.now())
  const [chosen, setChosen] = useState<WowChoice | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => panel.current?.focus(), [])
  // Le haut du voile de .wow-picker-backdrop.
  useTopShade('rgb(52 16 52)', 84)

  const choose = useCallback(
    (choice: WowChoice) => {
      if (chosen || performance.now() - openedAt < GUARD_MS) return
      setChosen(choice)
      onChoose(choice)
    },
    [chosen, openedAt, onChoose],
  )

  useEffect(() => {
    if (!chosen) return
    const timer = window.setTimeout(() => closeRef.current(), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [chosen])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const choice = event.metaKey || event.ctrlKey ? undefined : KEYS[event.key]
      if (!choice) return
      event.preventDefault()
      choose(choice)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [choose])

  return (
    <div className={chosen ? 'wow-picker leaving' : 'wow-picker'}>
      <button
        type="button"
        className="wow-picker-backdrop"
        tabIndex={-1}
        aria-label="Juste Waouh"
        onClick={() => choose('none')}
      />
      <div
        ref={panel}
        className="wow-picker-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wow-picker-title"
        tabIndex={-1}
      >
        <div className="wow-picker-photo">
          <img src={photo.thumbUrl} alt="" style={{ aspectRatio: `${photo.width} / ${photo.height}` }} />
          <FullHeart />
        </div>
        <h2 id="wow-picker-title">Waouh ! On la montre où ?</h2>
        <div className="wow-picker-choices">
          {CHOICES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className={chosen === choice.id ? `${choice.id} chosen` : choice.id}
              onClick={() => choose(choice.id)}
            >
              <UsageTiles tiles={choice.tiles} size={62} />
              {choice.label}
            </button>
          ))}
        </div>
        <button type="button" className="wow-picker-skip" onClick={() => choose('none')}>
          Juste Waouh
        </button>
      </div>
    </div>
  )
}
