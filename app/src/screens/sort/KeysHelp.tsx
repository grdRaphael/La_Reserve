import { SHORTCUT_HELP } from '../../lib/shortcuts'

/**
 * La fenêtre des raccourcis clavier (ticket n°31) : touche « ? » ou le lien de la bande du bas.
 * Elle se ferme avec « ? », Échap, ou un clic à côté.
 */
export function KeysHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="keys-help-layer">
      <button type="button" className="keys-help-backdrop" aria-label="Fermer l'aide" onClick={onClose} />
      <section className="keys-help" role="dialog" aria-modal="true" aria-labelledby="keys-help-title">
        <header>
          <h2 id="keys-help-title">Raccourcis clavier</h2>
          <button type="button" className="keys-help-close" onClick={onClose}>
            Fermer
          </button>
        </header>
        <div className="keys-help-groups">
          {SHORTCUT_HELP.map((group) => (
            <div key={group.title} className="keys-help-group">
              <h3>{group.title}</h3>
              <dl>
                {group.items.map((item) => (
                  <div key={item.label}>
                    <dt>
                      {item.keys.map((key) =>
                        key === '…' ? <span key={key}>…</span> : <kbd key={key}>{key}</kbd>,
                      )}
                    </dt>
                    <dd>{item.label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <p className="keys-help-note">Sur iPhone, les mêmes gestes se font du doigt.</p>
      </section>
    </div>
  )
}
