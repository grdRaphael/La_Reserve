import { ASPECT_TOOLS, FOCUS_TOOL } from '../../../shared/aspects'
import { setDialSound, togglePhotoTool, usePhotoTools } from '../../lib/usePhotoTools'
import { Emoji } from '../../ui/Emoji'

/**
 * Les réglages de la règle photo (retour du 07/12) : la mise au point toujours là, le reste au
 * choix. Le bouton à droite de la règle passe d'un outil coché à l'autre. Gardé sur ce téléphone.
 */
export function PhotoToolsPicker() {
  const { tools, sound } = usePhotoTools()
  return (
    <div className="style-picker">
      {ASPECT_TOOLS.map((tool) => {
        const locked = tool.id === FOCUS_TOOL.id
        const on = locked || tools.includes(tool.id)
        const values = tool.stops.filter((stop) => stop.label !== '—').map((stop) => stop.label)
        return (
          <label key={tool.id} className={on ? 'style-card chosen' : 'style-card'}>
            <span className="style-schematic ai-mode-icon" aria-hidden="true">
              <Emoji char={tool.emoji} />
            </span>
            <span className="style-text">
              <strong>{tool.label}</strong>
              <small>{locked ? `${values.join(' · ')} (toujours là)` : values.join(' · ')}</small>
            </span>
            <input
              type="checkbox"
              // L'interrupteur natif d'iOS (une case à cocher ailleurs).
              {...{ switch: '' }}
              className="photo-tool-switch"
              aria-label={tool.label}
              checked={on}
              disabled={locked}
              onChange={() => togglePhotoTool(tool.id)}
            />
          </label>
        )
      })}
      <label className={sound ? 'style-card chosen' : 'style-card'}>
        <span className="style-schematic ai-mode-icon" aria-hidden="true">
          <Emoji char="🔊" />
        </span>
        <span className="style-text">
          <strong>Cliquetis de la règle</strong>
          <small>Un petit clic à chaque graduation. Muet quand l’iPhone est en silencieux.</small>
        </span>
        <input
          type="checkbox"
          {...{ switch: '' }}
          className="photo-tool-switch"
          aria-label="Cliquetis de la règle"
          checked={sound}
          onChange={(event) => setDialSound(event.target.checked)}
        />
      </label>
      <p className="wheel-hint">
        Sous la photo, le bouton rond à droite de la règle passe d’un réglage coché à l’autre. Le choix vaut
        pour ce téléphone.
      </p>
    </div>
  )
}
