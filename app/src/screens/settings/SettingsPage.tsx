import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { ASPECT_TOOLS, FOCUS_TOOL } from '../../../shared/aspects'
import type { BackupInfo } from '../../../shared/backup'
import type { HealthResponse } from '../../../shared/health'
import type { MeResponse } from '../../../shared/me'
import { useAiStore } from '../../lib/aiStore'
import { apiGet } from '../../lib/api'
import { exportCsv, exportJson, lastFullDownload } from '../../lib/backupClient'
import { setExperiment, useExperiments } from '../../lib/experiments'
import { offsiteDue } from '../../lib/exportData'
import { HOLD_TIMES, LOVE_GESTURES } from '../../lib/loveHold'
import { createInvite, createResetLink, fetchAccounts, signOut } from '../../lib/signIn'
import { setAiMode, useAiMode } from '../../lib/useAiMode'
import { setBallStyle, useBallStyle } from '../../lib/useBallStyle'
import { setBubbleSize, useBubbleSize } from '../../lib/useBubbleSize'
import { setFloatingIcons, useFloatingIcons } from '../../lib/useFloatingIcons'
import { setFolderStyle, useFolderStyle } from '../../lib/useFolderStyle'
import { setHoldTime, useHoldTime } from '../../lib/useHoldTime'
import { setLoveGesture, useLoveGesture } from '../../lib/useLoveGesture'
import { useTopColor } from '../../lib/usePageColor'
import { setDialSound, togglePhotoTool, usePhotoTools } from '../../lib/usePhotoTools'
import { setToastStyle, useToastStyle } from '../../lib/useToastStyle'
import { setWheelStyle, useWheelStyle } from '../../lib/useWheelStyle'
import { BALL_STYLES, BUBBLE_SIZES, FOLDER_STYLES, WHEEL_STYLES } from '../../lib/wheelStyles'
import { Emoji } from '../../ui/Emoji'
import { LoveFlask } from '../../ui/LoveFlask'
import { FolderDeco } from '../sort/FolderDeco'
import { TOOL_ICONS } from '../sort/PhotoDial'
import { resetTutorial } from '../sort/Tutorial'
import { AI_MODE_CHOICES } from './aiModes'
import { Schematic } from './Schematic'
import {
  ArchiveIcon,
  BallIcon,
  BinIcon,
  BubblesIcon,
  CardsIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudIcon,
  DevelopIcon,
  DownloadIcon,
  FolderIcon,
  HandIcon,
  HeartIcon,
  HelpIcon,
  LogoutIcon,
  PaletteIcon,
  ServerIcon,
  ShareIcon,
  SparklesIcon,
  SpeakerIcon,
  TableIcon,
  UploadIcon,
  UserIcon,
  UserPlusIcon,
  WheelIcon,
} from './SettingsIcons'

/** Les écrans que la page Réglages ouvre (ils remplacent l'écran en cours). */
export type SettingsTarget = 'wheel' | 'gallery' | 'trash' | 'import' | 'lightroom'

/** Les couleurs des pastilles d'icônes, une par famille de réglages, comme dans Réglages. */
export type Tone = 'amber' | 'blue' | 'violet' | 'green' | 'red' | 'teal' | 'gray'

type Page = 'root' | 'wheel-style' | 'ball-style' | 'folder-style' | 'bubble-size' | 'love-hold'

const PAGE_TITLES: Record<Page, string> = {
  root: 'Réglages',
  'wheel-style': 'Style de la roue',
  'ball-style': 'Aspect des bulles',
  'folder-style': 'Aspect des dossiers',
  'bubble-size': 'Taille des bulles',
  'love-hold': 'Geste du Waouh',
}

/**
 * La page Réglages (retours du 07/12) : tous les réglages au même endroit, en plein écran,
 * dans l'esthétique des réglages des apps iPhone soignées (exemple envoyé le 07/12) :
 * - des groupes très arrondis sur fond noir, un titre de section au-dessus ;
 * - une ligne = une icône de couleur, un nom en gras, une ligne grise d'explication, et à
 *   droite un interrupteur, la valeur choisie et un chevron, ou une coche ;
 * - un bouton retour rond en haut à gauche : il remonte d'une page, et sur la première,
 *   il ramène à l'écran de l'app.
 * L'appui long sur la roue permet toujours de la modifier : on ne change pas ce que
 * l'amie connaît déjà.
 */
export function SettingsPage({
  onClose,
  onOpen,
  onReplayTutorial,
  extra,
}: {
  onClose: () => void
  onOpen: (target: SettingsTarget) => void
  /** Depuis le tri : le tutoriel se relance tout de suite. Sinon : au prochain tri. */
  onReplayTutorial?: () => void
  /** Une section en tête de la première page, apportée par l'écran qui ouvre les réglages. */
  extra?: ReactNode
}) {
  const [page, setPage] = useState<Page>('root')
  useTopColor('var(--bg)')
  const [direction, setDirection] = useState<'push' | 'pop' | 'enter'>('enter')
  const back = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    back.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const go = (next: Page) => {
    setDirection(next === 'root' ? 'pop' : 'push')
    setPage(next)
  }

  return (
    <div className="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      {/* Le bouton retour remonte d'une page ; sur la première, il ramène à l'app (retour du 07/12). */}
      <header className="settings-bar">
        <button
          ref={back}
          type="button"
          className="settings-back"
          aria-label={page === 'root' ? 'Fermer les réglages' : 'Retour aux réglages'}
          onClick={() => (page === 'root' ? onClose() : go('root'))}
        >
          <ChevronLeftIcon size={24} />
        </button>
        <h1 id="settings-title" className="settings-bar-title">
          {PAGE_TITLES[page]}
        </h1>
        <span aria-hidden="true" />
      </header>
      <div key={page} className={`settings-scroll is-${direction}`}>
        {page === 'root' ? (
          <>
            {extra}
            <RootPage onPage={go} onOpen={onOpen} onClose={onClose} onReplayTutorial={onReplayTutorial} />
          </>
        ) : page === 'wheel-style' ? (
          <WheelStylePage />
        ) : page === 'ball-style' ? (
          <BallStylePage />
        ) : page === 'folder-style' ? (
          <FolderStylePage />
        ) : page === 'bubble-size' ? (
          <BubbleSizePage />
        ) : (
          <LoveGesturePage />
        )}
      </div>
    </div>
  )
}

function RootPage({
  onPage,
  onOpen,
  onClose,
  onReplayTutorial,
}: {
  onPage: (page: Page) => void
  onOpen: (target: SettingsTarget) => void
  onClose: () => void
  onReplayTutorial?: () => void
}) {
  const style = useWheelStyle()
  const bubble = useBubbleSize()
  const ball = useBallStyle()
  const folder = useFolderStyle()
  const aiMode = useAiMode()
  const { quota } = useAiStore()
  const { tools, sound } = usePhotoTools()
  const floating = useFloatingIcons()
  const loveGesture = useLoveGesture()
  const [replayed, setReplayed] = useState(false)
  const styleLabel = WHEEL_STYLES.find((entry) => entry.id === style)?.label ?? ''
  const paused = quota?.state === 'paused'

  return (
    <>
      <ExperimentsGroup />
      <Group title="Roue" footer="Pendant le tri, garde le doigt sur une bulle pour modifier la roue.">
        <Row
          icon={<PaletteIcon />}
          tone="amber"
          label="Style"
          value={styleLabel}
          chevron
          onClick={() => onPage('wheel-style')}
        />
        <Row
          icon={<BallIcon />}
          tone="amber"
          label="Aspect des bulles"
          value={BALL_STYLES.find((entry) => entry.id === ball)?.label}
          chevron
          onClick={() => onPage('ball-style')}
        />
        <Row
          icon={<FolderIcon />}
          tone="amber"
          label="Aspect des dossiers"
          value={FOLDER_STYLES.find((entry) => entry.id === folder)?.label}
          chevron
          onClick={() => onPage('folder-style')}
        />
        <Row
          icon={<BubblesIcon />}
          tone="amber"
          label="Taille des bulles"
          value={bubble.label}
          chevron
          onClick={() => onPage('bubble-size')}
        />
        <Row
          icon={<WheelIcon />}
          tone="amber"
          label="Dossiers et tags"
          chevron
          onClick={() => onOpen('wheel')}
        />
      </Group>

      <Group title="Waouh" footer="Vers le haut, ou à droite en maintenant la photo.">
        <Row
          icon={<HeartIcon />}
          tone="red"
          label="Geste"
          value={loveGesture === 'up' ? 'Vers le haut' : 'En maintenant'}
          chevron
          onClick={() => onPage('love-hold')}
        />
      </Group>

      <Group
        title="Règle sous la photo"
        footer="Le bouton rond à droite de la règle passe d’un réglage allumé à l’autre. La mise au point reste toujours là."
      >
        {ASPECT_TOOLS.map((tool) => {
          const locked = tool.id === FOCUS_TOOL.id
          return (
            <Row
              key={tool.id}
              icon={TOOL_ICONS[tool.id]}
              tone="blue"
              label={tool.label}
              detail={tool.stops
                .filter((stop) => stop.label !== '—')
                .map((stop) => stop.label)
                .join(' · ')}
              toggle={{
                checked: locked || tools.includes(tool.id),
                disabled: locked,
                onChange: () => togglePhotoTool(tool.id),
              }}
            />
          )
        })}
        <Row
          icon={<SpeakerIcon />}
          tone="gray"
          label="Cliquetis"
          detail="Muet quand l’iPhone est en silencieux"
          toggle={{ checked: sound, onChange: (on) => setDialSound(on) }}
        />
      </Group>

      <Group
        title="Cartes"
        footer="Les images des cartes montent et descendent doucement, comme si elles flottaient."
      >
        <Row
          icon={<CardsIcon />}
          tone="teal"
          label="Images qui flottent"
          detail="À couper si le mouvement gêne"
          toggle={{ checked: floating, onChange: (on) => setFloatingIcons(on) }}
        />
      </Group>

      <Group
        title="Suggestions par IA"
        footer={
          paused
            ? 'L’offre gratuite du jour est épuisée : l’IA est en pause jusqu’à demain, le tri continue à la main.'
            : 'L’IA reste dans l’offre gratuite : si elle est épuisée, elle se met en pause jusqu’au lendemain.'
        }
        radio="Suggestions par IA"
      >
        {AI_MODE_CHOICES.map((mode) => (
          <Row
            key={mode.id}
            icon={mode.id === 'off' ? <HandIcon /> : <SparklesIcon />}
            tone={mode.id === 'off' ? 'gray' : 'violet'}
            label={mode.label}
            detail={mode.hint}
            checked={aiMode === mode.id}
            onClick={() => setAiMode(mode.id)}
          />
        ))}
      </Group>

      <Group title="Photos">
        <Row icon={<BinIcon />} tone="red" label="Corbeille" chevron onClick={() => onOpen('trash')} />
      </Group>

      <ComputerGroup onOpen={onOpen} />

      <BackupGroup />

      <Group
        title="Aide"
        footer={
          replayed && !onReplayTutorial ? 'Le tutoriel reviendra à la prochaine ouverture du tri.' : undefined
        }
      >
        <Row
          icon={<HelpIcon />}
          tone="gray"
          label="Revoir le tutoriel"
          chevron
          onClick={() => {
            resetTutorial()
            setReplayed(true)
            if (onReplayTutorial) {
              onReplayTutorial()
              onClose()
            }
          }}
        />
      </Group>

      <AccountGroup />

      <AboutGroup />
    </>
  )
}

function WheelStylePage() {
  const style = useWheelStyle()
  const chosen = WHEEL_STYLES.find((entry) => entry.id === style)
  return (
    <Group footer={chosen?.hint} radio="Style de la roue">
      {WHEEL_STYLES.map((entry) => (
        <Row
          key={entry.id}
          icon={<Schematic id={entry.id} />}
          tone="schematic"
          label={entry.label}
          checked={entry.id === style}
          onClick={() => setWheelStyle(entry.id)}
        />
      ))}
    </Group>
  )
}

function BallStylePage() {
  const ball = useBallStyle()
  return (
    <Group
      footer="Pour les roues Éventail, Anneau et Grand arc. Les deux roues en verre gardent leur verre."
      radio="Aspect des bulles"
    >
      {BALL_STYLES.map((entry) => (
        <Row
          key={entry.id}
          icon={
            <span
              className={`ball-swatch ball ball-${entry.id}`}
              style={{ '--item-color': '#2f9e6e' } as CSSProperties}
            >
              <Emoji char="🦁" className="fan-emoji" />
            </span>
          }
          tone="schematic"
          label={entry.label}
          detail={entry.hint}
          checked={entry.id === ball}
          onClick={() => setBallStyle(entry.id)}
        />
      ))}
    </Group>
  )
}

/** Un dossier d'exemple, pour comparer les styles. */
const SAMPLE = [
  { emoji: '🦁', color: '#E9A23B' },
  { emoji: '🐘', color: '#7C8DA6' },
  { emoji: '🦓', color: '#4C956C' },
  { emoji: '🦒', color: '#D98E4A' },
]

function FolderStylePage() {
  const ball = useBallStyle()
  const style = useFolderStyle()
  return (
    <Group
      footer="Pour reconnaître un dossier d’un tag sur la roue. Le Grand arc en verre garde les petites bulles."
      radio="Aspect des dossiers"
    >
      {FOLDER_STYLES.map((entry) => (
        <Row
          key={entry.id}
          icon={
            <span className="ball-swatch is-folder" style={{ '--item-color': '#2f9e6e' } as CSSProperties}>
              <FolderDeco part="back" peek={SAMPLE} style={entry.id} />
              <span className={`folder-ball ball ball-${ball}`}>
                <Emoji char="🐾" className="fan-emoji" />
              </span>
              <FolderDeco part="front" peek={SAMPLE} style={entry.id} />
            </span>
          }
          tone="schematic"
          label={entry.label}
          detail={entry.hint}
          checked={entry.id === style}
          onClick={() => setFolderStyle(entry.id)}
        />
      ))}
    </Group>
  )
}

function BubbleSizePage() {
  const size = useBubbleSize()
  return (
    <Group
      footer="Quand une roue a beaucoup de bulles, ses bulles rapetissent pour tenir à l’écran."
      radio="Taille des bulles"
    >
      {BUBBLE_SIZES.map((entry) => (
        <Row
          key={entry.id}
          icon={<BubblesIcon />}
          tone="amber"
          label={entry.label}
          checked={entry.id === size.id}
          onClick={() => setBubbleSize(entry.id)}
        />
      ))}
    </Group>
  )
}

/** Le geste du « Waouh » (demande du 22/12) et, s'il faut maintenir, le temps à tenir. */
function LoveGesturePage() {
  const gesture = useLoveGesture()
  return (
    <>
      <Group
        footer={
          gesture === 'up'
            ? 'Glisse la photo vers le haut : elle part dans Waouh, puis tu choisis où la montrer.'
            : 'Glisse la photo à droite et maintiens-la : le cœur se remplit. Vers le haut, elle part dans Expo et Insta ; en biais, dans Insta (à gauche) ou Expo (à droite) seulement.'
        }
        radio="Geste du Waouh"
      >
        {LOVE_GESTURES.map((entry) => (
          <Row
            key={entry.id}
            icon={<HeartIcon />}
            tone="red"
            label={entry.label}
            detail={entry.hint}
            checked={entry.id === gesture}
            onClick={() => setLoveGesture(entry.id)}
          />
        ))}
      </Group>
      {gesture === 'hold' && <HoldTimeChoice />}
    </>
  )
}

/** Le temps à tenir (demande du 22/12), avec un cœur pour l'essayer sur place. */
function HoldTimeChoice() {
  const time = useHoldTime()
  const [state, setState] = useState<'idle' | 'holding' | 'done'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const press = () => {
    clearTimeout(timer.current)
    setState('holding')
    timer.current = setTimeout(() => setState('done'), time.ms)
  }
  const release = () => {
    clearTimeout(timer.current)
    setState('idle')
  }

  return (
    <>
      <button
        type="button"
        className={`hold-try is-${state}`}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onKeyDown={(event) => {
          if (event.key === ' ' && !event.repeat) press()
        }}
        onKeyUp={release}
        onBlur={release}
        onContextMenu={(event) => event.preventDefault()}
      >
        <LoveFlask filling={state !== 'idle'} holdMs={time.ms} />
        <span role="status">
          {state === 'done'
            ? 'Waouh !'
            : state === 'holding'
              ? 'Maintiens…'
              : 'Maintiens le cœur pour essayer'}
        </span>
      </button>
      <Group
        footer="Si tu lâches avant que le cœur soit plein, la photo est gardée, sans Waouh."
        radio="Temps à maintenir pour un Waouh"
      >
        {HOLD_TIMES.map((entry) => (
          <Row
            key={entry.id}
            icon={<HeartIcon />}
            tone="red"
            label={entry.label}
            detail={entry.hint}
            checked={entry.id === time.id}
            onClick={() => setHoldTime(entry.id)}
          />
        ))}
      </Group>
    </>
  )
}

/** « 7 décembre » */
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

/**
 * Sauvegarde (ticket n°27) : la date de la dernière, et les exports d'un tap. Depuis la revue
 * qualité (lot 1), le texte dit exactement ce qui se passe, et rappelle une fois par mois de
 * garder une copie hors de Cloudflare.
 */
function BackupGroup() {
  const [latest, setLatest] = useState<BackupInfo | null | undefined>(undefined)
  const [downloaded, setDownloaded] = useState<string | null>(lastFullDownload)
  const [busy, setBusy] = useState<'csv' | 'json' | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    apiGet<{ backups: BackupInfo[] }>('/api/backups')
      .then(({ backups }) => live && setLatest(backups[0] ?? null))
      .catch(() => live && setLatest(null))
    return () => {
      live = false
    }
  }, [])

  const run = async (kind: 'csv' | 'json') => {
    setBusy(kind)
    setFailed(false)
    try {
      await (kind === 'csv' ? exportCsv() : exportJson())
      if (kind === 'json') setDownloaded(lastFullDownload())
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  const due = offsiteDue(downloaded)

  return (
    <Group
      title="Sauvegarde"
      footer={
        failed
          ? 'L’export a échoué. Vérifie la connexion et réessaie.'
          : `Chaque semaine, à l’ouverture de l’app, une copie du tri est rangée sur le serveur. ${
              due
                ? 'Pense à télécharger la sauvegarde complète et à la garder ailleurs (iCloud, disque dur) : à refaire une fois par mois.'
                : 'Une fois par mois, télécharge aussi la sauvegarde complète et garde-la ailleurs (iCloud, disque dur).'
            }`
      }
    >
      <Row
        icon={<CloudIcon />}
        tone="teal"
        label="Copie sur le serveur"
        value={latest === undefined ? '…' : latest ? dayMonth(latest.uploadedAt) : 'Aucune'}
      />
      <Row
        icon={<ArchiveIcon />}
        tone={due ? 'amber' : 'teal'}
        label={busy === 'json' ? 'Export en cours…' : 'Sauvegarde complète'}
        detail={
          downloaded
            ? `Téléchargée le ${dayMonth(downloaded)}${due ? ' : à refaire' : ''}`
            : 'Jamais téléchargée sur cet appareil'
        }
        action={<DownloadIcon />}
        disabled={busy !== null}
        onClick={() => run('json')}
      />
      <Row
        icon={<TableIcon />}
        tone="green"
        label={busy === 'csv' ? 'Export en cours…' : 'Exporter pour Excel'}
        detail="Un tableau des photos triées"
        action={<DownloadIcon />}
        disabled={busy !== null}
        onClick={() => run('csv')}
      />
    </Group>
  )
}

/**
 * Sur l'ordinateur : importer les photos (ticket n°14), puis rapporter le tri dans Lightroom
 * (tickets n°47 et 48). Seulement avec un compte : la démonstration n'a pas de vraies photos.
 */
function ComputerGroup({ onOpen }: { onOpen: (target: SettingsTarget) => void }) {
  const [canImport, setCanImport] = useState(false)

  useEffect(() => {
    let live = true
    apiGet<MeResponse>('/api/me')
      .then((me) => live && setCanImport(me.canImport))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  if (!canImport) return null
  return (
    <Group title="Sur l’ordinateur" footer="Le disque dur des photos branché, dans Chrome ou Edge.">
      <Row
        icon={<UploadIcon />}
        tone="blue"
        label="Importer des photos"
        detail="Ajouter un dossier au tri"
        chevron
        onClick={() => onOpen('import')}
      />
      <Row
        icon={<DevelopIcon />}
        tone="violet"
        label="Exporter pour Lightroom"
        detail="Étoiles, drapeaux et mots-clés"
        chevron
        onClick={() => onOpen('lightroom')}
      />
    </Group>
  )
}

/** Le compte connecté, et la déconnexion (ticket n°11). En démonstration : pas de compte. */
function AccountGroup() {
  const [me, setMe] = useState<MeResponse | null>(null)

  useEffect(() => {
    let live = true
    apiGet<MeResponse>('/api/me')
      .then((value) => live && setMe(value))
      .catch(() => live && setMe(null))
    return () => {
      live = false
    }
  }, [])

  if (!me) return null
  if (me.demo)
    return (
      <Group title="Compte" footer="Les photos sont des exemples, et l’import n’existe pas ici.">
        <Row icon={<UserIcon />} tone="gray" label="Version de démonstration" />
      </Group>
    )
  return (
    <>
      <Group title="Compte" footer="Sur iPhone, le mot de passe se remplit avec Face ID.">
        <Row icon={<UserIcon />} tone="blue" label="Connecté" value={me.username ?? ''} />
        <Row icon={<LogoutIcon />} tone="red" label="Se déconnecter" onClick={() => void signOut()} />
      </Group>
      {me.isAdmin && <InviteGroup />}
      {me.isAdmin && <AccountsGroup self={me.username} />}
    </>
  )
}

type Invitation = { code: string; link: string; expiresAt: number }

/** Partage un lien (feuille de partage de l'iPhone, sinon copie). Vrai si le lien a été copié. */
async function shareLink(text: string, link: string): Promise<boolean> {
  if (navigator.share) {
    // Annuler le partage n'est pas une erreur.
    await navigator.share({ title: 'La Réserve', text, url: link }).catch(() => undefined)
    return false
  }
  await navigator.clipboard.writeText(`${text}\n${link}`)
  return true
}

/**
 * Les autres comptes (administrateur) : un mot de passe oublié se remplace par un lien à usage
 * unique, valable 24 h, que la personne ouvre pour choisir elle-même un nouveau mot de passe.
 */
function AccountsGroup({ self }: { self: string | null }) {
  const [accounts, setAccounts] = useState<{ username: string; role: string }[] | null>(null)
  const [reset, setReset] = useState<(Invitation & { username: string }) | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'copied'>('idle')

  useEffect(() => {
    let live = true
    fetchAccounts()
      .then((list) => live && setAccounts(list.filter((item) => item.username !== self)))
      .catch(() => live && setAccounts([]))
    return () => {
      live = false
    }
  }, [self])

  const create = async (username: string) => {
    setState('busy')
    try {
      setReset({ ...(await createResetLink(username)), username })
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  if (!accounts || accounts.length === 0) return null
  const footer =
    state === 'failed'
      ? 'Le lien n’a pas pu être créé. Vérifie la connexion et réessaie.'
      : state === 'copied'
        ? 'Lien copié : colle-le dans un message.'
        : reset
          ? `Valable une seule fois, pendant 24 h. ${reset.username} choisira son nouveau mot de passe.`
          : 'Mot de passe oublié ? Envoie un lien pour en choisir un nouveau.'

  return (
    <Group title="Comptes" footer={footer}>
      {accounts.map((item) =>
        reset?.username === item.username ? (
          <Row
            key={item.username}
            icon={<ShareIcon />}
            tone="blue"
            label={`Envoyer le lien à ${item.username}`}
            detail="Pour choisir un nouveau mot de passe"
            onClick={() =>
              void shareLink(
                `Ton lien pour choisir un nouveau mot de passe sur La Réserve (valable 24 h) :`,
                reset.link,
              ).then((copied) => copied && setState('copied'))
            }
          />
        ) : (
          <Row
            key={item.username}
            icon={<UserIcon />}
            tone="gray"
            label={item.username}
            detail="Réinitialiser le mot de passe"
            disabled={state === 'busy'}
            onClick={() => void create(item.username)}
          />
        ),
      )}
    </Group>
  )
}

/** Inviter quelqu'un à créer son compte (administrateur) : un code à usage unique, et son lien. */
function InviteGroup() {
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'copied'>('idle')

  const create = async () => {
    setState('busy')
    try {
      setInvitation(await createInvite())
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  const share = async (current: Invitation) => {
    const text = `Ton invitation pour La Réserve : ouvre ce lien et crée ton compte (code ${current.code}).`
    if (await shareLink(text, current.link)) setState('copied')
  }

  const until = invitation
    ? new Date(invitation.expiresAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
    : ''
  const footer =
    state === 'failed'
      ? 'L’invitation n’a pas pu être créée. Vérifie la connexion et réessaie.'
      : state === 'copied'
        ? 'Lien copié : colle-le dans un message.'
        : invitation
          ? `Valable une seule fois, jusqu’au ${until}.`
          : 'Seules les personnes invitées peuvent créer un compte.'

  return (
    <Group title="Invitations" footer={footer}>
      {invitation ? (
        <>
          <Row icon={<UserPlusIcon />} tone="green" label="Code" value={invitation.code} />
          <Row
            icon={<ShareIcon />}
            tone="blue"
            label="Partager l’invitation"
            detail="Le lien ouvre l’app avec le code déjà rempli"
            onClick={() => void share(invitation)}
          />
        </>
      ) : (
        <Row
          icon={<UserPlusIcon />}
          tone="green"
          label={state === 'busy' ? 'Création…' : 'Inviter quelqu’un'}
          detail="Un code à usage unique, valable 7 jours"
          disabled={state === 'busy'}
          onClick={() => void create()}
        />
      )}
    </Group>
  )
}

function AboutGroup() {
  const [health, setHealth] = useState<HealthResponse | null | undefined>(undefined)

  useEffect(() => {
    let live = true
    apiGet<HealthResponse>('/api/health', [503])
      .then((value) => live && setHealth(value))
      .catch(() => live && setHealth(null))
    return () => {
      live = false
    }
  }, [])

  const up = health ? Object.values(health.checks).every(Boolean) : false
  return (
    <Group title="À propos" footer="La Réserve — trier ses photos de voyage comme on joue.">
      <Row
        icon={<ServerIcon />}
        tone="gray"
        label="Serveur"
        value={
          <span className="settings-status">
            {health !== undefined && <span className={up ? 'settings-dot ok' : 'settings-dot ko'} />}
            {health === undefined ? '…' : up ? 'En ligne' : 'Indisponible'}
          </span>
        }
      />
      {health && <Row icon={<ServerIcon />} tone="gray" label="Environnement" value={health.env} />}
    </Group>
  )
}

// ── Les briques : un groupe arrondi et ses lignes ──────────────────────────

/**
 * Expérimentations (demande du 18/12) : deux essais indépendants, éteints par défaut. La section
 * n'existe que pour les comptes qui y ont droit (voir server/experiments.ts) ; on revient à
 * l'app actuelle d'un geste, sans rien perdre : rien n'est changé dans les photos ni les dossiers.
 */
function ExperimentsGroup() {
  const { allowed, flags } = useExperiments()
  const toastStyle = useToastStyle()
  if (!allowed) return null
  return (
    <Group
      title="Expérimentations"
      footer="Des essais à comparer, éteints par défaut. Les éteindre ramène l’app actuelle, sans rien perdre."
    >
      <Row
        icon={<PaletteIcon />}
        tone="violet"
        label="Nouvelle direction artistique"
        detail="Les couleurs du Refuge : lilas, crème et framboise"
        toggle={{ checked: flags.refuge, onChange: (on) => setExperiment('refuge', on) }}
      />
      <Row
        icon={<HandIcon />}
        tone="violet"
        label="Tri simplifié"
        detail="Écarter ou Garder, puis toucher le dossier"
        toggle={{ checked: flags.simpleSort, onChange: (on) => setExperiment('simpleSort', on) }}
      />
      <Row
        icon={<PaletteIcon />}
        tone="violet"
        label="Message classique"
        detail="« Gardée sans tag » en toast simple, sans la bulle"
        toggle={{
          checked: toastStyle === 'sonner',
          onChange: (on) => setToastStyle(on ? 'sonner' : 'sileo'),
        }}
      />
    </Group>
  )
}

export function Group({
  title,
  footer,
  radio,
  children,
}: {
  /** Absent sur une sous-page : son titre est déjà dans la barre du haut. */
  title?: string
  footer?: string
  /** Un groupe de choix exclusifs : annoncé comme tel aux lecteurs d'écran. */
  radio?: string
  children: ReactNode
}) {
  return (
    <section className={title ? 'settings-group' : 'settings-group is-untitled'}>
      {title && <h2 className="settings-group-title">{title}</h2>}
      {radio ? (
        <div className="settings-list" role="radiogroup" aria-label={radio}>
          {children}
        </div>
      ) : (
        <div className="settings-list">{children}</div>
      )}
      {footer && <p className="settings-footer">{footer}</p>}
    </section>
  )
}

type RowProps = {
  icon: ReactNode
  tone: Tone | 'schematic'
  label: string
  detail?: string
  value?: ReactNode
  chevron?: boolean
  /** Un choix d'une liste : coche à droite quand il est pris. */
  checked?: boolean
  /** Une action (export) : son symbole à droite, à la place du chevron. */
  action?: ReactNode
  disabled?: boolean
  toggle?: { checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }
  onClick?: () => void
}

export function Row({
  icon,
  tone,
  label,
  detail,
  value,
  chevron,
  checked,
  action,
  disabled,
  toggle,
  onClick,
}: RowProps) {
  const body = (
    <>
      <span className={`settings-icon is-${tone}`} aria-hidden="true">
        {icon}
      </span>
      <span className="settings-text">
        <span className="settings-label">{label}</span>
        {detail && <span className="settings-detail">{detail}</span>}
      </span>
      {value !== undefined && <span className="settings-value">{value}</span>}
      {toggle && (
        <input
          type="checkbox"
          // L'interrupteur natif d'iOS (une case à cocher ailleurs).
          {...{ switch: '' }}
          className="settings-switch"
          checked={toggle.checked}
          disabled={toggle.disabled}
          onChange={(event) => toggle.onChange(event.target.checked)}
        />
      )}
      {checked !== undefined && (
        <span className="settings-check" aria-hidden="true">
          {checked && <CheckIcon size={20} />}
        </span>
      )}
      {action && (
        <span className="settings-chevron" aria-hidden="true">
          {action}
        </span>
      )}
      {chevron && (
        <span className="settings-chevron" aria-hidden="true">
          <ChevronRightIcon size={18} />
        </span>
      )}
    </>
  )

  if (toggle) {
    return (
      // biome-ignore lint/a11y/noLabelWithoutControl: l'interrupteur est dans `body`
      <label className={toggle.disabled ? 'settings-row is-locked' : 'settings-row'}>{body}</label>
    )
  }
  if (onClick && checked !== undefined) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: une ligne entière cliquable, comme dans Réglages
      <button
        type="button"
        role="radio"
        aria-checked={checked}
        className="settings-row is-button"
        onClick={onClick}
      >
        {body}
      </button>
    )
  }
  if (onClick) {
    return (
      <button type="button" className="settings-row is-button" disabled={disabled} onClick={onClick}>
        {body}
      </button>
    )
  }
  return <div className="settings-row">{body}</div>
}
