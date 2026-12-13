import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TestBurst } from '../../../shared/api'
import { fetchTestBursts } from '../../lib/api'
import { VERSION } from '../../lib/version'
import { ChevronDownIcon } from './Icons'

/** Une rafale à essayer : sur la carte (avec « Comparer avec N »), ou la comparaison ouverte. */
export type TestBurstChoice = { burstId: string | null; open: boolean }

/**
 * Mode test (demandes du 07, du 11 et du 12/12) : un bouton à côté du numéro de version. Les
 * animations sont validées et retirées ; il ne reste que les photos similaires : toutes les
 * rafales qu'on peut essayer, avec leur nombre de photos (2, 3, 4…). Chacune peut passer sur la
 * carte, pour essayer le bouton « Comparer avec N », ou ouvrir la comparaison directement.
 * La rafale choisie repart à trier, même si elle l'était déjà. Depuis la revue qualité (lot 1),
 * le menu permet aussi d'essayer l'écran « Oups » qui remplace une page blanche.
 */
export function DevMenu({ onPick }: { onPick: (choice: TestBurstChoice) => void }) {
  const [open, setOpen] = useState(false)
  /** null : en chargement ; 'unavailable' : pas de rafales de test ici (production). */
  const [bursts, setBursts] = useState<TestBurst[] | 'unavailable' | null>(null)
  /** Essai de l'écran « Oups » (revue qualité, lot 1) : ce menu plante exprès à l'affichage. */
  const [crash, setCrash] = useState(false)
  if (crash) throw new Error('Plantage d’essai (mode test)')

  useEffect(() => {
    if (!open) return
    let live = true
    setBursts(null)
    fetchTestBursts()
      .then((found) => live && setBursts(found))
      .catch(() => live && setBursts('unavailable'))
    return () => {
      live = false
    }
  }, [open])

  const pick = (choice: TestBurstChoice) => {
    setOpen(false)
    onPick(choice)
  }

  return (
    <>
      <button
        type="button"
        className="dev-button glass"
        onClick={() => setOpen(true)}
        aria-label={`Version ${VERSION}, mode test`}
        aria-expanded={open}
      >
        <strong>{VERSION}</strong>
        <span>Test</span>
        <ChevronDownIcon />
      </button>
      {open &&
        createPortal(
          <div className="dev-layer">
            <button type="button" className="plus-out" aria-label="Fermer" onClick={() => setOpen(false)} />
            <section className="dev-menu" role="dialog" aria-label="Mode test">
              <h2>Photos similaires</h2>
              {bursts === null && <p className="dev-note">Chargement des rafales…</p>}
              {bursts === 'unavailable' && (
                <>
                  <p className="dev-note">Pas de rafales de test ici.</p>
                  <div className="dev-burst-actions">
                    <button type="button" onClick={() => pick({ burstId: null, open: false })}>
                      Sur la carte
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => pick({ burstId: null, open: true })}
                    >
                      Comparer
                    </button>
                  </div>
                </>
              )}
              {Array.isArray(bursts) && bursts.length === 0 && (
                <p className="dev-note">Aucune rafale trouvée dans les photos.</p>
              )}
              {Array.isArray(bursts) && bursts.length > 0 && (
                <>
                  <p className="dev-note">
                    Choisis une rafale : elle repart à trier. « Sur la carte » montre le bouton « Comparer
                    avec », « Comparer » ouvre la comparaison.
                  </p>
                  <ul className="dev-bursts">
                    {bursts.map((burst) => (
                      <li key={burst.burstId}>
                        <img src={burst.thumbUrl} alt="" />
                        <div className="dev-burst-text">
                          <strong>{burst.count} photos</strong>
                          <span>{describe(burst)}</span>
                        </div>
                        <div className="dev-burst-actions">
                          <button type="button" onClick={() => pick({ burstId: burst.burstId, open: false })}>
                            Sur la carte
                          </button>
                          <button
                            type="button"
                            className="primary"
                            onClick={() => pick({ burstId: burst.burstId, open: true })}
                          >
                            Comparer
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h2>Écran de secours</h2>
              <p className="dev-note">
                Fait planter l’écran exprès, pour voir ce qui s’affiche à la place d’une page blanche.
              </p>
              <div className="dev-burst-actions">
                <button type="button" onClick={() => setCrash(true)}>
                  Essayer l’écran « Oups »
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  )
}

/** « Export Test App · 15/10 à 07:42:05 » : le dossier, puis le moment de la rafale. */
function describe({ folder, takenAt }: TestBurst): string {
  const time = takenAt ? new Date(takenAt) : null
  if (!time || Number.isNaN(time.getTime())) return folder
  const day = time.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
  const hour = time.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return `${folder} · ${day} à ${hour}`
}
