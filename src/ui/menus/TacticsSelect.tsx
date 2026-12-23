import {
  FLYING_KEEPER_MODES,
  POWER_PLAY_DEFENCES,
  POWER_PLAY_SHAPES,
  type PowerPlayDefence,
  type PowerPlayShape,
  FORMATIONS,
  PRESSING_HEIGHTS,
  SET_PIECE_KINDS,
  SET_PIECE_ROUTINES,
  CUSTOM_ROUTINE_IDS,
  CUSTOM_ROTATION_IDS,
  type CustomRotationId,
  type CustomRoutineId,
  type FlyingKeeperMode,
} from '../../simulation/Tactics'
import { FORMATION_PATTERNS, MAX_PICKED_VARIATIONS } from '../../ai/team/rotationLibrary'
import { useUi } from '../store'
import { useT } from '../useT'

/**
 * Up to `MAX_PICKED_VARIATIONS` of a list picked for matches (none picked: all of them, varied). The
 * rest are greyed out once the limit is reached.
 */
function VariationPicker<T extends string>(props: {
  label: string
  options: readonly T[]
  picked: readonly T[]
  name: (id: T) => string
  onChange: (picked: T[]) => void
  testId: string
  /** Label and buttons on one row, no hint (the set pieces: they fit the pause menu). */
  inline?: boolean
  /** No label of its own: the card heading names it. */
  bare?: boolean
}) {
  const t = useT()
  const full = props.picked.length >= MAX_PICKED_VARIATIONS
  const toggle = (id: T) =>
    props.onChange(
      props.picked.includes(id)
        ? props.picked.filter((p) => p !== id)
        : props.options.filter((o) => o === id || props.picked.includes(o)),
    )
  return (
    <div className={props.inline ? 'setup-row inline' : 'setup-row'} title={t('setup.variations.help')}>
      {!props.bare && <span className="setup-label">{props.label}</span>}
      <div className="segmented multi" role="group" aria-label={props.label} data-testid={props.testId}>
        {props.options.map((id) => {
          const on = props.picked.includes(id)
          return (
            <button
              key={id}
              data-testid={`${props.testId}-${id}`}
              className={on ? 'active' : ''}
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => toggle(id)}
            >
              {props.name(id)}
            </button>
          )
        })}
      </div>
      {!props.inline && (
        <p className="card-help">
          {props.picked.length === 0 ? t('setup.variations.all') : t('setup.variations.some')}
        </p>
      )}
    </div>
  )
}

/**
 * The human team's formation and pressing height (Quick Match setup and the pause menu). Remembered; a
 * running match gets the change as a `SetTactics` command (GameSession).
 */
export function TacticsSelect() {
  const t = useT()
  const formation = useUi((s) => s.quickMatch.formation)
  const pressing = useUi((s) => s.quickMatch.pressing)
  const setPieces = useUi((s) => s.quickMatch.setPieces)
  const flyingKeeper = useUi((s) => s.quickMatch.flyingKeeper)
  const powerPlayShape = useUi((s) => s.quickMatch.powerPlayShape)
  const powerPlayDefence = useUi((s) => s.quickMatch.powerPlayDefence)
  const rotation = useUi((s) => s.quickMatch.rotation)
  const customRoutines = useUi((s) => s.quickMatch.customRoutines)
  const customRotations = useUi((s) => s.quickMatch.customRotations)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  return (
    <div className="dialog-cols tactics-cols">
      <div className="dialog-section">
        <section className="dialog-card">
          <h3>{t('setup.formation')}</h3>
          <div className="segmented" role="group" aria-label={t('setup.formation')}>
            {FORMATIONS.map((f) => (
              <button
                key={f}
                data-testid={`formation-${f}`}
                className={f === formation ? 'active' : ''}
                title={t(`setup.formation.${f}`)}
                onClick={() => setQuickMatch({ formation: f })}
              >
                {f}
              </button>
            ))}
          </div>
          <p className="card-help">{t(`setup.formation.${formation}`)}</p>
        </section>

        <section className="dialog-card">
          <h3>{t('setup.pressing')}</h3>
          <div className="segmented" role="group" aria-label={t('setup.pressing')}>
            {PRESSING_HEIGHTS.map((h) => (
              <button
                key={h}
                data-testid={`pressing-${h}`}
                className={h === pressing ? 'active' : ''}
                onClick={() => setQuickMatch({ pressing: h })}
              >
                {t(`setup.pressing.${h}`)}
              </button>
            ))}
          </div>
          <p className="card-help">{t(`setup.pressing.${pressing}.help`)}</p>
        </section>

        <section className="dialog-card">
          <h3>{t('setup.flyingKeeper')}</h3>
          {/* (One row with the 5 v 4 and 4 v 5 choices: no scrollbar in the dialog.) */}
          <div className="pp-row">
            <select
              data-testid="flying-keeper"
              aria-label={t('setup.flyingKeeper')}
              value={flyingKeeper}
              onChange={(e) => setQuickMatch({ flyingKeeper: e.target.value as FlyingKeeperMode })}
            >
              {FLYING_KEEPER_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`setup.flyingKeeper.${m}`)}
                </option>
              ))}
            </select>
            <select
              data-testid="pp-shape"
              aria-label={t('setup.powerPlayShape')}
              title={t(`setup.powerPlayShape.${powerPlayShape}.help`)}
              value={powerPlayShape}
              onChange={(e) => setQuickMatch({ powerPlayShape: e.target.value as PowerPlayShape })}
            >
              {POWER_PLAY_SHAPES.map((v) => (
                <option key={v} value={v}>
                  {`${t('setup.powerPlayShape')}: ${v}`}
                </option>
              ))}
            </select>
            <select
              data-testid="pp-defence"
              aria-label={t('setup.powerPlayDefence')}
              title={t('setup.powerPlayDefence.help')}
              value={powerPlayDefence}
              onChange={(e) => setQuickMatch({ powerPlayDefence: e.target.value as PowerPlayDefence })}
            >
              {POWER_PLAY_DEFENCES.map((v) => (
                <option key={v} value={v}>
                  {`${t('setup.powerPlayDefence')}: ${t(`setup.powerPlayDefence.${v}`)}`}
                </option>
              ))}
            </select>
          </div>
          <p className="card-help">{t('setup.flyingKeeper.help')}</p>
        </section>
      </div>

      <div className="dialog-section">
        <section className="dialog-card">
          <h3>
            {t('setup.rotations')}
            <span className="card-sub">{t('setup.pickUpTo')}</span>
          </h3>
          <VariationPicker
            label={t('setup.rotations')}
            options={[
              ...FORMATION_PATTERNS[formation],
              ...CUSTOM_ROTATION_IDS.filter((id) => customRotations[formation]?.[id]),
            ]}
            picked={rotation.patterns?.[formation] ?? []}
            name={(k) =>
              k.startsWith('own')
                ? customRotations[formation]?.[k as CustomRotationId]?.name ||
                  t('setup.pattern.own', { n: Number(k.slice(3)) })
                : `${t(`setup.pattern.${k as Exclude<typeof k, CustomRotationId>}`)}${customRotations[formation]?.[k] ? ' ✎' : ''}`
            }
            onChange={(list) =>
              setQuickMatch({
                rotation: { ...rotation, patterns: { ...rotation.patterns, [formation]: list } },
              })
            }
            testId="patterns"
            bare
          />
        </section>

        <section className="dialog-card">
          <h3>
            {t('setup.setPieces')}
            <span className="card-sub">{t('setup.pickUpTo')}</span>
          </h3>
          {SET_PIECE_KINDS.map((k) => (
            <VariationPicker
              key={k}
              label={t(`setup.setPiece.${k}`)}
              options={[
                ...SET_PIECE_ROUTINES[k],
                ...CUSTOM_ROUTINE_IDS.filter((id) => customRoutines[k]?.[id]),
              ]}
              picked={setPieces[k]}
              name={(id) =>
                id.startsWith('own')
                  ? customRoutines[k]?.[id as CustomRoutineId]?.name ||
                    t('setup.routine.own', { n: Number(id.slice(3)) })
                  : `${t(`setup.routine.${id as Exclude<typeof id, CustomRoutineId>}`)}${customRoutines[k]?.[id] ? ' ✎' : ''}`
              }
              onChange={(list) => setQuickMatch({ setPieces: { ...setPieces, [k]: list } })}
              testId={`setpiece-${k}`}
              inline
            />
          ))}
          <p className="card-help">{t('setup.setPieces.help')}</p>
        </section>
      </div>
    </div>
  )
}

/** The 5 v 4 shape and the 4 v 5 zone (the setup's tactics tab and the Tactical Lab). */
export function PowerPlayChoice(props: {
  shape: PowerPlayShape
  defence: PowerPlayDefence
  onShape: (v: PowerPlayShape) => void
  onDefence: (v: PowerPlayDefence) => void
}) {
  const t = useT()
  return (
    <>
      <div className="lab-row">
        <span>{t('setup.powerPlayShape')}</span>
        <div className="segmented" role="group" aria-label={t('setup.powerPlayShape')}>
          {POWER_PLAY_SHAPES.map((v) => (
            <button
              key={v}
              data-testid={`pp-shape-${v}`}
              className={v === props.shape ? 'active' : ''}
              title={t(`setup.powerPlayShape.${v}.help`)}
              onClick={() => props.onShape(v)}
            >
              {t(`setup.powerPlayShape.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="lab-row">
        <span>{t('setup.powerPlayDefence')}</span>
        <div className="segmented" role="group" aria-label={t('setup.powerPlayDefence')}>
          {POWER_PLAY_DEFENCES.map((v) => (
            <button
              key={v}
              data-testid={`pp-defence-${v}`}
              className={v === props.defence ? 'active' : ''}
              onClick={() => props.onDefence(v)}
            >
              {t(`setup.powerPlayDefence.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="card-help">{t('setup.powerPlayDefence.help')}</p>
    </>
  )
}
