import {
  ISLAND_ROCKS,
  ISLAND_SIZE_MAX,
  ISLAND_SIZE_MIN,
  ISLAND_SKIES,
  type IslandRocks,
} from '../../../shared/islandLook'
import { ResetIcon, SparklesIcon } from '../settings/SettingsIcons'
import { Group, Row } from '../settings/SettingsPage'
import { scenes } from './Island'
import { resetIslandLook, setIslandLook, useIslandLook } from './look'
import { SKY_LABELS } from './Sky'
import './look.css'

const ROCK_LABELS: Record<IslandRocks, string> = {
  none: 'Aucun',
  few: 'Quelques-uns',
  many: 'Beaucoup',
}

function Choice<T extends string>({
  label,
  options,
  names,
  value,
  onChange,
}: {
  label: string
  options: readonly T[]
  names: Record<T, string>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="settings-row look-row">
      <span className="settings-label">{label}</span>
      <div className="look-segment" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: des boutons segmentés, comme sur iPhone
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === value}
            onClick={() => onChange(option)}
          >
            {names[option]}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * « Apparence de la Réserve » (demande du 18/12) : en tête des réglages ouverts depuis l'accueil
 * des îles, donc pour le seul compte admin. Chaque choix s'applique tout de suite ; le dernier
 * bouton revient aux réglages conseillés par le prototype.
 */
export function LookGroup() {
  const look = useIslandLook()
  return (
    <>
      <Group
        title="Apparence de la Réserve"
        footer="Visible seulement sur ton compte. Les dessins des îles ne changent pas : le ciel et les rochers se posent autour."
      >
        <Choice
          label="Fond du ciel"
          options={ISLAND_SKIES}
          names={SKY_LABELS}
          value={look.sky}
          onChange={(sky) => setIslandLook({ sky })}
        />
        <Choice
          label="Rochers flottants"
          options={ISLAND_ROCKS}
          names={ROCK_LABELS}
          value={look.rocks}
          onChange={(rocks) => setIslandLook({ rocks })}
        />
        <Row
          icon={<SparklesIcon />}
          tone="violet"
          label="Animations du décor"
          detail="Le vent, les nuages et les rochers qui flottent"
          toggle={{ checked: look.decor, onChange: (decor) => setIslandLook({ decor }) }}
        />
      </Group>
      <Group
        title="Taille des îles"
        footer="100 % : la taille conseillée. Les grandes îles prennent alors toute la largeur et descendent derrière le choix de l’île. Le plan rapproché de La pousse : 133 %."
      >
        {scenes.map((scene) => {
          const value = look.sizes[scene.id]
          return (
            <label key={scene.id} className="settings-row look-row look-size">
              <span className="look-size-head">
                <span className="settings-label">{scene.name}</span>
                <span className="settings-value">{value} %</span>
              </span>
              <input
                type="range"
                min={ISLAND_SIZE_MIN}
                max={ISLAND_SIZE_MAX}
                step={1}
                value={value}
                list={scene.id === 'pousse' ? 'look-closeup' : undefined}
                onChange={(event) =>
                  setIslandLook({ sizes: { ...look.sizes, [scene.id]: Number(event.target.value) } })
                }
              />
            </label>
          )
        })}
        <datalist id="look-closeup">
          <option value="100" />
          <option value="133" />
        </datalist>
        <Row
          icon={<ResetIcon />}
          tone="gray"
          label="Revenir aux réglages conseillés"
          detail="Archipel, quelques rochers, tailles à 100 %"
          onClick={resetIslandLook}
        />
      </Group>
    </>
  )
}
