import { useEffect, useRef, useState } from 'react'
import {
  type ImportItem,
  type ImportProgress,
  ImportStopped,
  planImport,
  regroupOnline,
  runImport,
} from '../lib/import/run'
import {
  entriesFromInput,
  groupPhotos,
  type SourcePhoto,
  sourceFormat,
  walkDirectory,
} from '../lib/import/scan'
import { ChevronLeftIcon, FolderIcon, PhotoIcon, UploadIcon } from './settings/SettingsIcons'
import { Group, Row } from './settings/SettingsPage'

type DirectoryPicker = (options?: {
  id?: string
  mode?: 'read' | 'readwrite'
}) => Promise<Parameters<typeof walkDirectory>[0]>

/** Le sélecteur de dossier de Chrome et Edge (absent de Safari et Firefox). */
export function directoryPicker(): DirectoryPicker | null {
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
  return typeof picker === 'function' ? picker.bind(window) : null
}

/** Un ordinateur (souris ou pavé tactile) : l'import ne se fait pas depuis l'iPhone. */
export function onComputer(): boolean {
  return window.matchMedia('(pointer: fine)').matches
}

type Found = { rootName: string; photos: SourcePhoto[]; todo: ImportItem[]; online: number }

type State =
  | { step: 'choose'; error?: string }
  | { step: 'scan'; files: number }
  | { step: 'ready'; found: Found }
  | { step: 'run'; found: Found; progress: ImportProgress; startedAt: number }
  | { step: 'done'; found: Found; progress: ImportProgress; stopped?: string; cancelled: boolean }

/** « 1 photo envoyée », « 12 photos envoyées ». */
export function count(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`
}

function formatCounts(photos: SourcePhoto[]): string {
  const counts = { 'CR3+JPG': 0, CR3: 0, JPG: 0 }
  for (const photo of photos) counts[sourceFormat(photo)]++
  return [
    counts['CR3+JPG'] && `${counts['CR3+JPG']} en RAW + JPG`,
    counts.CR3 && `${counts.CR3} en RAW seul`,
    counts.JPG && `${counts.JPG} en JPG seul`,
  ]
    .filter(Boolean)
    .join(' · ')
}

function remaining(startedAt: number, progress: ImportProgress): string {
  if (progress.done < 3) return 'Calcul du temps restant…'
  const perPhoto = (Date.now() - startedAt) / progress.done
  const minutes = Math.ceil((perPhoto * (progress.total - progress.done)) / 60_000)
  return minutes <= 1 ? 'Moins d’une minute restante' : `Environ ${minutes} min restantes`
}

/**
 * Importer des photos depuis l'app, sur l'ordinateur (ticket n°14) : on choisit le dossier
 * (le disque dur entier ou un dossier), l'app trouve les photos, en fait des copies légères
 * et les met en ligne. Les originaux ne sont jamais modifiés, ni envoyés. Relancer l'import
 * n'envoie que les nouvelles photos.
 */
export function ImportScreen({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  const [state, setState] = useState<State>({ step: 'choose' })
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const running = state.step === 'run'

  // Pendant l'import : l'écran reste allumé, et quitter la page demande confirmation.
  useEffect(() => {
    if (!running) return
    let lock: { release(): Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<typeof lock> } }
    nav.wakeLock
      ?.request('screen')
      .then((value) => {
        lock = value
      })
      .catch(() => {})
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      void lock?.release()
    }
  }, [running])

  const found = async (rootName: string, photos: SourcePhoto[]) => {
    if (photos.length === 0) {
      setState({ step: 'choose', error: `Aucune photo (.CR3 ou .JPG) dans « ${rootName} ».` })
      return
    }
    try {
      const { todo, online } = await planImport(photos)
      // Les photos déjà en ligne profitent de la règle actuelle des rafales et séries.
      // Sans gravité si ça échoue : le prochain import s'en chargera.
      if (online > 0) await regroupOnline().catch(() => undefined)
      setState({ step: 'ready', found: { rootName, photos, todo, online } })
    } catch (err) {
      setState({ step: 'choose', error: err instanceof Error ? err.message : 'Le serveur ne répond pas.' })
    }
  }

  const choose = async () => {
    const picker = directoryPicker()
    if (!picker) {
      input.current?.click()
      return
    }
    try {
      const root = await picker({ id: 'reserve-photos', mode: 'read' })
      setState({ step: 'scan', files: 0 })
      const entries = await walkDirectory(root, (files) => {
        if (files % 50 === 0) setState({ step: 'scan', files })
      })
      await found(root.name, groupPhotos(entries, root.name))
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return // choix annulé
      setState({ step: 'choose', error: 'Impossible de lire ce dossier.' })
    }
  }

  const fromInput = async (files: FileList | null) => {
    if (!files?.length) return
    setState({ step: 'scan', files: files.length })
    const { rootName, entries } = entriesFromInput(files)
    await found(rootName, groupPhotos(entries, rootName))
  }

  const start = async (found: Found) => {
    const controller = new AbortController()
    abort.current = controller
    const startedAt = Date.now()
    const empty: ImportProgress = {
      total: found.todo.length,
      done: 0,
      sent: 0,
      created: 0,
      updated: 0,
      errors: [],
      current: null,
    }
    setState({ step: 'run', found, progress: empty, startedAt })
    let last = empty
    try {
      last = await runImport(found.todo, {
        signal: controller.signal,
        onProgress: (progress) => {
          last = progress
          setState({ step: 'run', found, progress, startedAt })
        },
      })
      setState({ step: 'done', found, progress: last, cancelled: controller.signal.aborted })
    } catch (err) {
      const stopped =
        err instanceof ImportStopped
          ? err.message
          : 'L’import s’est arrêté. Relance-le : il reprendra où il en était.'
      setState({ step: 'done', found, progress: last, stopped, cancelled: false })
    }
  }

  const close = () => {
    if (running && !window.confirm('Arrêter l’import ? Les photos déjà envoyées sont gardées.')) return
    abort.current?.abort()
    onClose()
  }

  return (
    <main className="settings import">
      <header className="settings-bar">
        <button type="button" className="settings-back" onClick={close} aria-label="Fermer">
          <ChevronLeftIcon size={24} />
        </button>
        <h1 className="settings-bar-title">Importer des photos</h1>
        <span aria-hidden="true" />
      </header>

      <div className="settings-scroll">
        <input
          ref={input}
          type="file"
          hidden
          multiple
          // Choisir un dossier entier (Safari et Firefox sur ordinateur).
          {...{ webkitdirectory: '' }}
          onChange={(event) => void fromInput(event.target.files)}
        />

        {state.step === 'choose' &&
          (onComputer() ? (
            <Group
              title="Dossier des photos"
              footer={
                state.error ??
                'Choisis le disque dur ou le dossier qui contient les photos. Les originaux ne sont jamais modifiés ni envoyés : l’app en fait des copies légères pour le tri.'
              }
            >
              <Row
                icon={<FolderIcon />}
                tone="blue"
                label="Choisir le dossier"
                detail="Tous ses sous-dossiers sont parcourus"
                chevron
                onClick={() => void choose()}
              />
            </Group>
          ) : (
            <Group
              title="Sur ordinateur"
              footer="Branche le disque dur des photos à un ordinateur, ouvre La Réserve dans Chrome ou Edge, puis reviens ici."
            >
              <Row icon={<FolderIcon />} tone="gray" label="L’import se fait depuis un ordinateur" />
            </Group>
          ))}

        {state.step === 'scan' && (
          <Group title="Recherche des photos" footer="Le dossier est seulement lu.">
            <Row
              icon={<FolderIcon />}
              tone="blue"
              label="Recherche en cours…"
              value={`${state.files} fichiers`}
            />
          </Group>
        )}

        {state.step === 'ready' && (
          <>
            <Group title={state.found.rootName} footer={formatCounts(state.found.photos)}>
              <Row
                icon={<PhotoIcon />}
                tone="blue"
                label={count(state.found.photos.length, 'photo trouvée', 'photos trouvées')}
              />
              {state.found.online > 0 && (
                <Row
                  icon={<UploadIcon />}
                  tone="gray"
                  label={count(state.found.online, 'déjà en ligne', 'déjà en ligne')}
                  detail="Elles ne sont pas renvoyées"
                />
              )}
            </Group>
            <Group
              footer={
                state.found.todo.length === 0
                  ? 'Tout est déjà en ligne.'
                  : 'Laisse cette page ouverte pendant l’import. S’il s’arrête, relance-le : il reprendra où il en était.'
              }
            >
              {state.found.todo.length > 0 && (
                <Row
                  icon={<UploadIcon />}
                  tone="green"
                  label={`Importer ${count(state.found.todo.length, 'photo', 'photos')}`}
                  chevron
                  onClick={() => void start(state.found)}
                />
              )}
              <Row
                icon={<FolderIcon />}
                tone="gray"
                label="Choisir un autre dossier"
                chevron
                onClick={() => setState({ step: 'choose' })}
              />
            </Group>
          </>
        )}

        {state.step === 'run' && (
          <Group
            title="Import en cours"
            footer="Laisse cette page ouverte. L’ordinateur ne se mettra pas en veille."
          >
            <div className="import-progress">
              <div className="import-numbers">
                <strong>
                  {state.progress.done} / {state.progress.total}
                </strong>
                <span>{remaining(state.startedAt, state.progress)}</span>
              </div>
              <progress max={state.progress.total} value={state.progress.done} />
              <p className="import-current">{state.progress.current ?? 'Préparation…'}</p>
              {state.progress.errors.length > 0 && (
                <p className="import-warning">
                  {count(
                    state.progress.errors.length,
                    'photo n’a pas pu être lue',
                    'photos n’ont pas pu être lues',
                  )}
                </p>
              )}
            </div>
            <Row icon={<UploadIcon />} tone="red" label="Arrêter" onClick={() => abort.current?.abort()} />
          </Group>
        )}

        {state.step === 'done' && (
          <>
            <Group
              title={
                state.stopped ? 'Import interrompu' : state.cancelled ? 'Import arrêté' : 'Import terminé'
              }
              footer={
                state.stopped ??
                (state.cancelled
                  ? 'Les photos déjà envoyées sont gardées. Relance l’import pour envoyer les autres.'
                  : 'Les nouvelles photos arrivent dans le tri, dans un ordre mélangé.')
              }
            >
              <Row
                icon={<PhotoIcon />}
                tone="green"
                label={count(state.progress.sent, 'photo envoyée', 'photos envoyées')}
                value={`sur ${state.progress.total}`}
              />
              <Row icon={<PhotoIcon />} tone="amber" label="Commencer le tri" chevron onClick={onStart} />
              <Row
                icon={<FolderIcon />}
                tone="gray"
                label="Importer un autre dossier"
                chevron
                onClick={() => setState({ step: 'choose' })}
              />
            </Group>
            {state.progress.errors.length > 0 && (
              <Group
                title={count(state.progress.errors.length, 'photo non importée', 'photos non importées')}
                footer="Ces fichiers sont peut-être abîmés. Les autres photos ne sont pas concernées."
              >
                {state.progress.errors.slice(0, 50).map((error) => (
                  <Row
                    key={error.path}
                    icon={<PhotoIcon />}
                    tone="red"
                    label={error.path}
                    detail={error.message}
                  />
                ))}
              </Group>
            )}
          </>
        )}
      </div>
    </main>
  )
}
