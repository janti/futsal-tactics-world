import {
  SCENARIOS,
  SCENARIO_ORDER,
  SCENARIO_OUTCOMES,
  TRAINING_DRILLS,
  type ScenarioId,
} from '../../lab/scenarios'
import { AI_STATE_COLORS } from '../../rendering/AIDebugOverlay'
import type { TranslationKey } from '../../localization/i18n'
import {
  CUSTOM_ROUTINE_IDS,
  FORMATIONS,
  PRESSING_HEIGHTS,
  SET_PIECE_KINDS,
  SET_PIECE_ROUTINES,
  type DrawnRoutineId,
  type SituationId,
  type SetPieceKind,
} from '../../simulation/Tactics'
import { PATTERN_KINDS, type PatternKind } from '../../ai/team/rotationLibrary'
import { ROUTINE_SCENARIO, scenarioRoutine } from '../../lab/drawings'
import { useUi, type DrawingRef, type LabMode } from '../store'
import { useT } from '../useT'
import { RotationSettingsPanel } from './RotationSettingsPanel'
import { PowerPlayChoice } from './TacticsSelect'

const MODES: LabMode[] = ['watch', 'attack', 'defend']
const SPEEDS = [0.25, 0.5, 1]
const LEGEND_STATES = ['run', 'support', 'press', 'chase', 'cover', 'intercept'] as const

/**
 * Tactical Lab panel (Milestone 6, stage 4): pick a situation, who you are in it (watch, attack,
 * defend), the tactics of both sides and the speed; the situation starts again after every attempt
 * and the outcomes are counted. The AI view (key 7) shows what every computer player intends.
 */
export function TacticalLab() {
  const t = useT()
  const lab = useUi((s) => s.lab)
  const setLab = useUi((s) => s.setLab)
  const reset = useUi((s) => s.resetLabScenario)
  const clear = useUi((s) => s.clearLabResults)
  const aiDebug = useUi((s) => s.aiDebug)
  const toggleAiDebug = useUi((s) => s.toggleAiDebug)
  const routines = useUi((s) => s.quickMatch.customRoutines)
  const openEditor = useUi((s) => s.setRoutineEditor)
  const tryOwn = useUi((s) => s.tryOwnRoutine)
  const rotations = useUi((s) => s.quickMatch.customRotations)
  const openRotationEditor = useUi((s) => s.setRotationEditor)
  const tryOwnRotation = useUi((s) => s.tryOwnRotation)
  // The drawn routines (own ones and edited library ones) are situations too: "own:<set piece>:<id>".
  const owns = SET_PIECE_KINDS.flatMap((k) =>
    [...CUSTOM_ROUTINE_IDS, ...SET_PIECE_ROUTINES[k]]
      .filter((id) => routines[k]?.[id])
      .map((id) => ({
        value: `own:${k}:${id}`,
        label: `${t(`setup.setPiece.${k}`)}: ${
          id.startsWith('own')
            ? routines[k]![id]!.name || t('setup.routine.own', { n: Number(id.slice(3)) })
            : `${t(`setup.routine.${id}` as TranslationKey)} ${t('tlab.edited')}`
        }`,
      })),
  )
  // And the drawn rotations and situations: "rot:<group>:<id>".
  const ownRotations = [...FORMATIONS, 'situations' as const].flatMap((g) =>
    Object.entries(rotations[g] ?? {}).map(([id, r]) => ({
      value: `rot:${g}:${id}`,
      label:
        g === 'situations'
          ? `${t(`scenario.${id}` as TranslationKey)} ${t('tlab.edited')}`
          : `${g}: ${
              id.startsWith('own')
                ? r.name || t('setup.pattern.own', { n: Number(id.slice(3)) })
                : `${t(`setup.pattern.${id}` as TranslationKey)} ${t('tlab.edited')}`
            }`,
    })),
  )
  // The drawing behind what is on: opened by "Edit this one".
  const editThis = () => {
    const routine = lab?.ownRoutine ?? (lab && scenarioRoutine(lab.scenario))
    if (routine) return openEditor(true, routine)
    if (!lab) return
    const id = lab.scenario
    const pattern = PATTERN_KINDS.includes(id as PatternKind)
    openRotationEditor(
      true,
      lab.ownRotation ?? {
        group: pattern ? SCENARIOS[id].attackFormation : 'situations',
        id: id as SituationId,
      },
    )
  }
  if (!lab) return null
  if (lab.training) return <TrainingPanel />
  const sc = SCENARIOS[lab.scenario]
  const r = lab.results
  const pct = (n: number) => (r.attempts ? `${Math.round((n / r.attempts) * 100)} %` : '—')

  return (
    <aside className="camera-lab tactical-lab" data-testid="tactical-lab" aria-label={t('tlab.title')}>
      <header>
        <h3>{t('tlab.title')}</h3>
      </header>
      <p className="setting-help">{t('tlab.help')}</p>

      <h4>{t('tlab.scenario')}</h4>
      <label className="lab-scenario">
        <select
          aria-label={t('tlab.scenario')}
          data-testid="tlab-scenario"
          value={
            lab.ownRoutine
              ? `own:${lab.ownRoutine.kind}:${lab.ownRoutine.id}`
              : lab.ownRotation
                ? `rot:${lab.ownRotation.group}:${lab.ownRotation.id}`
                : lab.scenario
          }
          onChange={(e) => {
            const v = e.target.value
            if (v.startsWith('own:')) {
              const [, k, id] = v.split(':') as [string, SetPieceKind, DrawnRoutineId]
              tryOwn(k, id)
            } else if (v.startsWith('rot:')) {
              const [, group, id] = v.split(':') as [string, DrawingRef['group'], DrawingRef['id']]
              tryOwnRotation({ group, id })
            } else setLab({ scenario: v as ScenarioId })
          }}
        >
          {SCENARIO_ORDER.map((id) => (
            <option key={id} value={id}>
              {t(`scenario.${id}` as TranslationKey)}
            </option>
          ))}
          {ownRotations.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          {owns.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <p className="setting-help">
        {lab.ownRoutine && lab.scenario === ROUTINE_SCENARIO[lab.ownRoutine.kind]
          ? t('tlab.ownRoutine')
          : lab.ownRotation
            ? t(lab.ownRotation.group === 'situations' ? 'tlab.ownSituation' : 'tlab.ownRotation')
            : t(`scenario.${lab.scenario}.desc` as TranslationKey)}
      </p>
      <div className="lab-buttons">
        <button className="primary" data-testid="tlab-reset" onClick={reset}>
          {t('tlab.reset')}
        </button>
        <button data-testid="tlab-edit-this" title={t('tlab.editThis.help')} onClick={editThis}>
          {t('tlab.editThis')}
        </button>
      </div>
      <label className="setup-check">
        <input
          type="checkbox"
          checked={lab.autoRepeat}
          onChange={(e) => setLab({ autoRepeat: e.target.checked })}
        />
        <span>{t('tlab.autoRepeat')}</span>
      </label>
      <div className="lab-editors">
        <span>{t('tlab.ownMoves')}</span>
        <button data-testid="tlab-routine-editor" title={t('routine.title')} onClick={() => openEditor(true)}>
          {t('tlab.editor.setPiece')}
        </button>
        <button
          data-testid="tlab-rotation-editor"
          title={t('rotEdit.title')}
          onClick={() => openRotationEditor(true)}
        >
          {t('tlab.editor.rotation')}
        </button>
      </div>

      <h4>{t('tlab.section.teams')}</h4>
      <div className="lab-row">
        <span>{t('tlab.mode')}</span>
        <div className="segmented">
          {MODES.map((m) => (
            <button
              key={m}
              data-testid={`tlab-mode-${m}`}
              className={lab.mode === m ? 'active' : ''}
              onClick={() => setLab({ mode: m })}
            >
              {t(`tlab.mode.${m}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="lab-row">
        <span>{t('tlab.formation')}</span>
        <div className="segmented">
          {FORMATIONS.map((f) => (
            <button
              key={f}
              data-testid={`tlab-formation-${f}`}
              className={lab.formation === f ? 'active' : ''}
              onClick={() => setLab({ formation: f })}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <div className="lab-row">
        <span>{t('tlab.pressing')}</span>
        <div className="segmented">
          {PRESSING_HEIGHTS.map((h) => (
            <button
              key={h}
              data-testid={`tlab-pressing-${h}`}
              className={lab.pressing === h ? 'active' : ''}
              onClick={() => setLab({ pressing: h })}
            >
              {t(`setup.pressing.${h}`)}
            </button>
          ))}
        </div>
      </div>
      {SCENARIOS[lab.scenario].powerPlay && !lab.ownRotation && (
        <PowerPlayChoice
          shape={lab.ppShape}
          defence={lab.ppDefence}
          onShape={(ppShape) => setLab({ ppShape })}
          onDefence={(ppDefence) => setLab({ ppDefence })}
        />
      )}
      <label className="setup-check">
        <input
          type="checkbox"
          data-testid="tlab-rotations"
          checked={lab.rotations}
          onChange={(e) => setLab({ rotations: e.target.checked })}
        />
        <span>{t('tlab.rotations')}</span>
      </label>
      <label className="setup-check" title={t('tlab.drill.desc')}>
        <input
          type="checkbox"
          data-testid="tlab-drill"
          checked={lab.drill && !(sc.powerPlay && !lab.ownRotation)}
          disabled={!!sc.powerPlay && !lab.ownRotation}
          onChange={(e) => setLab({ drill: e.target.checked })}
        />
        <span>{t('tlab.drill')}</span>
      </label>
      {lab.rotations && SCENARIOS[lab.scenario].rotation && (
        <label className="setup-check" title={t('tlab.demo.desc')}>
          <input
            type="checkbox"
            data-testid="tlab-demo"
            checked={lab.demo}
            onChange={(e) => setLab({ demo: e.target.checked })}
          />
          <span>{t('tlab.demo')}</span>
        </label>
      )}
      {lab.rotations && (
        <details className="lab-rotations">
          <summary>{t('rot.section')}</summary>
          <RotationSettingsPanel
            testId="tlab-rot"
            value={lab.rotation}
            onChange={(rotation) => setLab({ rotation })}
            onFormation={(formation) => setLab({ formation })}
          />
        </details>
      )}

      <h4>{t('tlab.section.view')}</h4>
      <div className="lab-row">
        <span>{t('tlab.speed')}</span>
        <div className="segmented">
          {SPEEDS.map((v) => (
            <button
              key={v}
              data-testid={`tlab-speed-${v}`}
              className={lab.speed === v ? 'active' : ''}
              onClick={() => setLab({ speed: v })}
            >
              {v}×
            </button>
          ))}
        </div>
      </div>
      <label className="setup-check">
        <input type="checkbox" data-testid="tlab-ai-debug" checked={aiDebug} onChange={toggleAiDebug} />
        <span>{t('tlab.aiDebug')}</span>
      </label>

      <h4 className="lab-results-head">
        {t('tlab.results')}
        <button className="link" onClick={clear}>
          {t('tlab.clear')}
        </button>
      </h4>
      <table className="lab-results" data-testid="tlab-results">
        <tbody>
          <tr>
            <th>{t('tlab.attempts')}</th>
            <td data-testid="tlab-attempts">{r.attempts}</td>
          </tr>
          {SCENARIO_OUTCOMES.filter((o) => o !== 'conceded' || r.outcomes.conceded > 0).map((o) => (
            <tr key={o}>
              <th>{t(`outcome.${o}` as TranslationKey)}</th>
              <td>
                {r.outcomes[o]} <span className="lab-pct">{pct(r.outcomes[o])}</span>
              </td>
            </tr>
          ))}
          {sc.rotation && (
            <tr>
              <th>{t('tlab.rotationRate')}</th>
              <td>
                {r.rotationStarted} / {r.rotationCompleted}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {aiDebug && (
        <>
          <h4>{t('tlab.legend')}</h4>
          <ul className="lab-legend">
            {LEGEND_STATES.map((k) => (
              <li key={k}>
                <span className="lab-swatch" style={{ background: AI_STATE_COLORS[k] }} />
                {t(`debug.state.${k}` as TranslationKey)}
              </li>
            ))}
            <li>{t('debug.legend.target')}</li>
            <li>{t('debug.legend.marking')}</li>
            <li>{t('debug.legend.rotation')}</li>
            <li>{t('debug.legend.reserved')}</li>
            <li>{t('debug.legend.vacated')}</li>
            <li>{t('debug.legend.pass')}</li>
          </ul>
        </>
      )}
    </aside>
  )
}

/**
 * Training mode (M8): the drill, a restart button and the tally; no clock, the drill starts again
 * after every attempt (the carrier's spot changes from one attempt to the next).
 */
function TrainingPanel() {
  const t = useT()
  const lab = useUi((s) => s.lab)!
  const openTraining = useUi((s) => s.openTraining)
  const reset = useUi((s) => s.resetLabScenario)
  const clear = useUi((s) => s.clearLabResults)
  const current =
    TRAINING_DRILLS.find((d) => d.scenario === lab.scenario && d.defend === (lab.mode === 'defend')) ??
    TRAINING_DRILLS[0]!
  const r = lab.results
  const pct = (n: number) => (r.attempts ? `${Math.round((n / r.attempts) * 100)} %` : '—')
  return (
    <aside className="camera-lab tactical-lab" data-testid="training" aria-label={t('train.title')}>
      <header>
        <h3>{t('train.title')}</h3>
      </header>
      <h4>{t('train.drill')}</h4>
      <div className="segmented training-drills" role="group" aria-label={t('train.drill')}>
        {TRAINING_DRILLS.map((d) => (
          <button
            key={d.id}
            data-testid={`train-drill-${d.id}`}
            className={d.id === current.id ? 'active' : ''}
            onClick={() => openTraining(d.id)}
          >
            {t(`train.drill.${d.id}` as TranslationKey)}
          </button>
        ))}
      </div>
      <p className="setting-help">{t(`train.drill.${current.id}.desc` as TranslationKey)}</p>
      <div className="lab-buttons">
        <button className="primary" data-testid="tlab-reset" onClick={reset}>
          {t('tlab.reset')}
        </button>
      </div>
      <h4 className="lab-results-head">
        {t('tlab.results')}
        <button className="link" onClick={clear}>
          {t('tlab.clear')}
        </button>
      </h4>
      <table className="lab-results" data-testid="tlab-results">
        <tbody>
          <tr>
            <th>{t('tlab.attempts')}</th>
            <td data-testid="tlab-attempts">{r.attempts}</td>
          </tr>
          {SCENARIO_OUTCOMES.filter((o) => o !== 'conceded' || r.outcomes.conceded > 0).map((o) => (
            <tr key={o}>
              <th>{t(`outcome.${o}` as TranslationKey)}</th>
              <td>
                {r.outcomes[o]} <span className="lab-pct">{pct(r.outcomes[o])}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="setting-help">{t('train.help')}</p>
    </aside>
  )
}
