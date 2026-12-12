import { useEffect, useState } from 'react'
import { download, fetchPage } from '../lib/backupClient'
import {
  type CopyPlan,
  copySelection,
  countActions,
  type Dir,
  planCopy,
  planXmp,
  SELECTIONS,
  type Selection,
  selectDecisions,
  writeXmp,
  type XmpPlan,
} from '../lib/lightroom/folder'
import { buildXmp, type Decision, hasDecision, hasRaw, loadDecisions, xmpPath } from '../lib/lightroom/xmp'
import { buildZip } from '../lib/lightroom/zip'
import { count, directoryPicker, onComputer } from './ImportScreen'
import {
  CheckIcon,
  ChevronLeftIcon,
  CopyIcon,
  DevelopIcon,
  DownloadIcon,
  FolderIcon,
  PhotoIcon,
} from './settings/SettingsIcons'
import { Group, Row } from './settings/SettingsPage'

type Failure = { path: string; message: string }

type Task =
  | { kind: 'idle' }
  | { kind: 'check'; done: number; total: number }
  | { kind: 'xmp-preview'; plan: XmpPlan }
  | { kind: 'xmp-write'; done: number; total: number }
  | { kind: 'xmp-done'; written: number; failed: Failure[] }
  | { kind: 'copy-preview'; plan: CopyPlan; source: Dir; selection: Selection }
  | { kind: 'copy-run'; bytesDone: number; bytes: number }
  | { kind: 'copy-done'; copied: number; skipped: number; failed: Failure[] }
  | { kind: 'error'; message: string }

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go`
  return `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString('fr-FR')} Mo`
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError'

/**
 * Rapporter le tri dans Lightroom (tickets n°47 et 48), depuis l'ordinateur :
 * - écrire un fichier .xmp à côté de chaque original (étoiles, drapeaux, mots-clés) ;
 * - ou copier une sélection (originaux + .xmp) dans un dossier, à importer dans Lightroom ;
 * - ou télécharger les .xmp dans un zip (Safari, Firefox).
 * Toujours un aperçu avant d'écrire. Les originaux ne sont jamais modifiés.
 */
export function LightroomScreen({ onClose }: { onClose: () => void }) {
  const [decisions, setDecisions] = useState<Decision[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [task, setTask] = useState<Task>({ kind: 'idle' })
  const [selection, setSelection] = useState<Selection>('kept')
  const picker = directoryPicker()
  const busy = task.kind === 'check' || task.kind === 'xmp-write' || task.kind === 'copy-run'

  useEffect(() => {
    let live = true
    loadDecisions(fetchPage)
      .then((value) => live && setDecisions(value))
      .catch(() => live && setLoadError(true))
    return () => {
      live = false
    }
  }, [])

  const sorted = decisions?.filter(hasDecision) ?? []
  const withRaw = sorted.filter(hasRaw)
  const rejected = sorted.filter((d) => d.status === 'rejected').length

  const checkXmp = async () => {
    if (!picker || !decisions) return
    try {
      const root = (await picker({ id: 'reserve-photos', mode: 'readwrite' })) as unknown as Dir
      setTask({ kind: 'check', done: 0, total: withRaw.length })
      const plan = await planXmp(root, decisions, (done, total) => setTask({ kind: 'check', done, total }))
      setTask({ kind: 'xmp-preview', plan })
    } catch (err) {
      if (isAbort(err)) return
      setTask({
        kind: 'error',
        message: 'Impossible de lire ce dossier. Vérifie que le disque est bien branché.',
      })
    }
  }

  const write = async (plan: XmpPlan) => {
    const result = await writeXmp(plan.tasks, (done, total) => setTask({ kind: 'xmp-write', done, total }))
    setTask({ kind: 'xmp-done', ...result })
  }

  const checkCopy = async () => {
    if (!picker || !decisions) return
    const chosen = selectDecisions(decisions, selection)
    try {
      const source = (await picker({ id: 'reserve-photos', mode: 'read' })) as unknown as Dir
      setTask({ kind: 'check', done: 0, total: chosen.length })
      const plan = await planCopy(source, chosen, (done, total) => setTask({ kind: 'check', done, total }))
      setTask({ kind: 'copy-preview', plan, source, selection })
    } catch (err) {
      if (isAbort(err)) return
      setTask({
        kind: 'error',
        message: 'Impossible de lire ce dossier. Vérifie que le disque est bien branché.',
      })
    }
  }

  const copy = async (plan: CopyPlan, source: Dir) => {
    if (!picker) return
    try {
      const destination = (await picker({ id: 'reserve-export', mode: 'readwrite' })) as unknown as Dir & {
        isSameEntry?: (other: unknown) => Promise<boolean>
      }
      if (await destination.isSameEntry?.(source)) {
        setTask({
          kind: 'error',
          message:
            'Choisis un autre dossier que celui des photos : un dossier vide, par exemple « Pour Lightroom ».',
        })
        return
      }
      setTask({ kind: 'copy-run', bytesDone: 0, bytes: plan.bytes })
      const result = await copySelection(plan.tasks, destination, (bytesDone) =>
        setTask({ kind: 'copy-run', bytesDone, bytes: plan.bytes }),
      )
      setTask({ kind: 'copy-done', ...result })
    } catch (err) {
      if (isAbort(err)) return
      setTask({
        kind: 'error',
        message: 'La copie s’est arrêtée. Relance-la : les fichiers déjà copiés seront sautés.',
      })
    }
  }

  const downloadZip = () => {
    const entries = withRaw.map((decision) => ({
      path: xmpPath(decision.sourcePath),
      content: buildXmp(decision),
    }))
    entries.push({
      path: 'LISEZMOI.txt',
      content:
        'Fichiers XMP de La Réserve : un par photo triée, avec le même nom que le RAW.\r\n' +
        'Copie chaque fichier .xmp à côté de son fichier .CR3 (même dossier), puis importe les photos dans Lightroom Classic.\r\n' +
        'Ne remplace jamais un dossier entier : copie seulement les fichiers .xmp.\r\n',
    })
    const day = new Date().toISOString().slice(0, 10)
    download(new Blob([buildZip(entries)], { type: 'application/zip' }), `la-reserve-xmp-${day}.zip`)
  }

  const reset = () => setTask({ kind: 'idle' })

  return (
    <main className="settings lightroom">
      <header className="settings-bar">
        <button type="button" className="settings-back" onClick={onClose} aria-label="Fermer" disabled={busy}>
          <ChevronLeftIcon size={24} />
        </button>
        <h1 className="settings-bar-title">Exporter pour Lightroom</h1>
        <span aria-hidden="true" />
      </header>

      <div className="settings-scroll">
        {loadError && <p className="settings-footer">Impossible de charger le tri. Vérifie la connexion.</p>}
        {!decisions && !loadError && <p className="settings-footer">Chargement du tri…</p>}

        {decisions && (
          <Group
            title="Le tri"
            footer="Dans Lightroom : étoiles pour le coup de cœur, drapeau « Retenue » ou « Rejetée », et mots-clés rangés sous « La Réserve » (catégorie, sujets, Expo, Insta…)."
          >
            <Row
              icon={<PhotoIcon />}
              tone="green"
              label={count(sorted.length - rejected, 'photo gardée', 'photos gardées')}
            />
            <Row
              icon={<PhotoIcon />}
              tone="red"
              label={count(rejected, 'photo écartée', 'photos écartées')}
            />
            <Row
              icon={<PhotoIcon />}
              tone="gray"
              label={count(decisions.length - sorted.length, 'photo à trier', 'photos à trier')}
              detail="Rien n’est écrit pour elles"
            />
          </Group>
        )}

        {decisions && task.kind === 'idle' && (
          <>
            {picker && onComputer() ? (
              <>
                <Group
                  title="À côté des originaux"
                  footer="Un fichier .xmp à côté de chaque photo RAW du disque dur, lu par Lightroom Classic à l’import. Les photos ne sont pas modifiées. Un aperçu s’affiche avant d’écrire."
                >
                  <Row
                    icon={<DevelopIcon />}
                    tone="violet"
                    label="Écrire les fichiers XMP"
                    detail={count(withRaw.length, 'photo triée en RAW', 'photos triées en RAW')}
                    chevron
                    disabled={withRaw.length === 0}
                    onClick={() => void checkXmp()}
                  />
                </Group>

                <Group title="Copier une sélection" radio="Sélection à copier">
                  {(Object.keys(SELECTIONS) as Selection[]).map((id) => (
                    <Row
                      key={id}
                      icon={<PhotoIcon />}
                      tone="blue"
                      label={SELECTIONS[id].label}
                      detail={`${SELECTIONS[id].detail} · ${selectDecisions(decisions, id).length}`}
                      checked={selection === id}
                      onClick={() => setSelection(id)}
                    />
                  ))}
                </Group>
                <Group footer="Les originaux (RAW et JPG) et leur .xmp sont copiés dans un dossier à part, à importer dans Lightroom. Rien n’est déplacé.">
                  <Row
                    icon={<CopyIcon />}
                    tone="blue"
                    label="Copier la sélection"
                    chevron
                    disabled={selectDecisions(decisions, selection).length === 0}
                    onClick={() => void checkCopy()}
                  />
                </Group>
              </>
            ) : (
              <p className="settings-footer">
                Pour écrire directement sur le disque dur, ouvre La Réserve sur l’ordinateur dans Chrome ou
                Edge.
              </p>
            )}

            <Group
              title="Télécharger"
              footer="Un zip avec les fichiers .xmp, rangés comme sur le disque. Copie chaque .xmp à côté de son .CR3, sans remplacer de dossier."
            >
              <Row
                icon={<DownloadIcon />}
                tone="teal"
                label="Télécharger les XMP"
                detail="Fichier zip"
                action={<DownloadIcon />}
                disabled={withRaw.length === 0}
                onClick={downloadZip}
              />
            </Group>

            <Group
              title="Dans Lightroom Classic"
              footer="Fichier › Importer des photos, choisis le dossier, puis « Ajouter » : les étoiles, drapeaux et mots-clés arrivent avec les photos. Si elles sont déjà dans Lightroom : sélectionne-les, puis Métadonnées › Lire les métadonnées des fichiers."
            >
              <Row icon={<DevelopIcon />} tone="gray" label="Mots-clés" value="La Réserve" />
            </Group>
          </>
        )}

        {task.kind === 'check' && (
          <Group title="Vérification du disque" footer="Rien n’est encore écrit.">
            <div className="import-progress">
              <div className="import-numbers">
                <strong>
                  {task.done} / {task.total}
                </strong>
                <span>Recherche des originaux…</span>
              </div>
              <progress max={task.total || 1} value={task.done} />
            </div>
          </Group>
        )}

        {task.kind === 'xmp-preview' && (
          <XmpPreview plan={task.plan} onWrite={() => void write(task.plan)} onCancel={reset} />
        )}

        {task.kind === 'xmp-write' && (
          <Group title="Écriture des fichiers XMP" footer="Laisse cette page ouverte.">
            <div className="import-progress">
              <div className="import-numbers">
                <strong>
                  {task.done} / {task.total}
                </strong>
              </div>
              <progress max={task.total || 1} value={task.done} />
            </div>
          </Group>
        )}

        {task.kind === 'xmp-done' && (
          <Done
            title="Fichiers XMP écrits"
            lines={[count(task.written, 'fichier écrit', 'fichiers écrits')]}
            failed={task.failed}
            footer="Importe maintenant le dossier dans Lightroom Classic (Fichier › Importer des photos)."
            onBack={reset}
          />
        )}

        {task.kind === 'copy-preview' && (
          <>
            <Group
              title={`Aperçu · ${SELECTIONS[task.selection].label}`}
              footer={
                task.plan.missing.length > 0
                  ? 'Des originaux sont introuvables : vérifie le dossier choisi. Les autres peuvent être copiés.'
                  : 'Choisis ensuite le dossier où copier : un dossier vide, par exemple « Pour Lightroom ».'
              }
            >
              <Row
                icon={<PhotoIcon />}
                tone="blue"
                label={count(task.plan.tasks.length, 'photo à copier', 'photos à copier')}
                value={formatBytes(task.plan.bytes)}
              />
              {task.plan.missing.length > 0 && (
                <Row
                  icon={<PhotoIcon />}
                  tone="red"
                  label={count(task.plan.missing.length, 'original introuvable', 'originaux introuvables')}
                />
              )}
            </Group>
            <Group>
              <Row
                icon={<FolderIcon />}
                tone="green"
                label="Choisir où copier"
                chevron
                disabled={task.plan.tasks.length === 0}
                onClick={() => void copy(task.plan, task.source)}
              />
              <Row icon={<ChevronLeftIcon />} tone="gray" label="Annuler" onClick={reset} />
            </Group>
          </>
        )}

        {task.kind === 'copy-run' && (
          <Group title="Copie en cours" footer="Laisse cette page ouverte.">
            <div className="import-progress">
              <div className="import-numbers">
                <strong>
                  {formatBytes(task.bytesDone)} / {formatBytes(task.bytes)}
                </strong>
              </div>
              <progress max={task.bytes || 1} value={task.bytesDone} />
            </div>
          </Group>
        )}

        {task.kind === 'copy-done' && (
          <Done
            title="Copie terminée"
            lines={[
              count(task.copied, 'fichier copié', 'fichiers copiés'),
              ...(task.skipped ? [count(task.skipped, 'fichier déjà là', 'fichiers déjà là')] : []),
            ]}
            failed={task.failed}
            footer="Dans Lightroom : Fichier › Importer des photos, choisis ce dossier, puis « Ajouter »."
            onBack={reset}
          />
        )}

        {task.kind === 'error' && (
          <Group title="Oups" footer={task.message}>
            <Row icon={<ChevronLeftIcon />} tone="gray" label="Retour" onClick={reset} />
          </Group>
        )}
      </div>
    </main>
  )
}

function XmpPreview({
  plan,
  onWrite,
  onCancel,
}: {
  plan: XmpPlan
  onWrite: () => void
  onCancel: () => void
}) {
  const counts = countActions(plan.tasks)
  const toWrite = counts.create + counts.update
  return (
    <>
      <Group
        title="Aperçu"
        footer={
          counts.missing > 0
            ? 'Des originaux sont introuvables : vérifie que tu as choisi le bon dossier (celui de l’import). Les autres fichiers peuvent être écrits.'
            : 'Rien n’est encore écrit. Les photos elles-mêmes ne sont jamais modifiées.'
        }
      >
        <Row
          icon={<DevelopIcon />}
          tone="violet"
          label={count(counts.create, 'fichier XMP à créer', 'fichiers XMP à créer')}
        />
        {counts.update > 0 && (
          <Row
            icon={<DevelopIcon />}
            tone="violet"
            label={count(counts.update, 'fichier à mettre à jour', 'fichiers à mettre à jour')}
          />
        )}
        {counts.same > 0 && (
          <Row icon={<CheckIcon />} tone="gray" label={count(counts.same, 'déjà à jour', 'déjà à jour')} />
        )}
        {counts.keep > 0 && (
          <Row
            icon={<DevelopIcon />}
            tone="amber"
            label={count(
              counts.keep,
              'XMP de Lightroom laissé tel quel',
              'XMP de Lightroom laissés tels quels',
            )}
            detail="Déjà retouchées : on n’y touche pas"
          />
        )}
        {counts.missing > 0 && (
          <Row
            icon={<PhotoIcon />}
            tone="red"
            label={count(counts.missing, 'original introuvable', 'originaux introuvables')}
          />
        )}
        {plan.jpgOnly > 0 && (
          <Row
            icon={<PhotoIcon />}
            tone="gray"
            label={count(plan.jpgOnly, 'photo en JPG seul', 'photos en JPG seul')}
            detail="Lightroom ne lit pas de XMP à côté d’un JPG"
          />
        )}
      </Group>
      <Group>
        <Row
          icon={<DevelopIcon />}
          tone="green"
          label={toWrite ? `Écrire ${count(toWrite, 'fichier', 'fichiers')}` : 'Rien à écrire'}
          chevron
          disabled={toWrite === 0}
          onClick={onWrite}
        />
        <Row icon={<ChevronLeftIcon />} tone="gray" label="Annuler" onClick={onCancel} />
      </Group>
    </>
  )
}

function Done({
  title,
  lines,
  failed,
  footer,
  onBack,
}: {
  title: string
  lines: string[]
  failed: Failure[]
  footer: string
  onBack: () => void
}) {
  return (
    <>
      <Group title={title} footer={footer}>
        {lines.map((line) => (
          <Row key={line} icon={<CheckIcon />} tone="green" label={line} />
        ))}
        <Row icon={<ChevronLeftIcon />} tone="gray" label="Terminé" onClick={onBack} />
      </Group>
      {failed.length > 0 && (
        <Group title={count(failed.length, 'erreur', 'erreurs')}>
          {failed.slice(0, 50).map((failure) => (
            <Row
              key={failure.path}
              icon={<PhotoIcon />}
              tone="red"
              label={failure.path}
              detail={failure.message}
            />
          ))}
        </Group>
      )}
    </>
  )
}
