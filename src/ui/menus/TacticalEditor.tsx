import { useRef, useState, type PointerEvent } from 'react'
import { diamondAnchor, template } from '../../ai/positioning/Formation'
import { worldToTeam, type TeamRelative } from '../../core/coords'
import type { TranslationKey } from '../../localization/i18n'
import type { PlayerRole } from '../../simulation/MatchState'
import { COURT } from '../../simulation/SimulationConfig'
import {
  DEFAULT_TACTICS,
  DUTIES,
  FORMATIONS,
  PRESSING_HEIGHTS,
  PRESS_TRIGGER_KINDS,
  PRESS_TUNING_LIMIT,
  blockTopOf,
  type CustomShape,
  type Duty,
  type Formation,
  type OutfieldRole,
  type PressingHeight,
  type PressTuning,
} from '../../simulation/Tactics'
import { CUSTOM_SPOT, TACTIC_NAME_MAX, TACTIC_SLOT_COUNT, useUi } from '../store'
import { useT } from '../useT'

const ROLES: readonly PlayerRole[] = ['GK', 'FIXO', 'ALA_L', 'ALA_R', 'PIVOT']
type View = 'attack' | 'defend'
/** Where the opponents have the ball in the defence view (team-relative depth): their build-up. */
const DEFEND_BALL_DEPTH = 0.75
const L = COURT.halfLength * 2
const W = COURT.halfWidth * 2

/** Team-relative spot to the court picture (own goal on the left, attacking to the right; metres). */
function toSvg(r: TeamRelative): { x: number; y: number } {
  return { x: r.depth * L, y: ((1 + r.lateral) / 2) * W }
}

/**
 * The team's shape on the court: the attacking template (or the player's own spots drawn for this
 * formation), or the defensive block with the press line.
 */
function shapeSpots(
  view: View,
  formation: Formation,
  pressing: PressingHeight,
  custom: CustomShape | null,
  pressTuning: PressTuning | null,
) {
  const ball = { lateral: 0, depth: DEFEND_BALL_DEPTH }
  const tactics = { ...DEFAULT_TACTICS, formation, pressing, ...(pressTuning ? { pressTuning } : {}) }
  const worldBall = { x: 0, y: (ball.depth * 2 - 1) * COURT.halfLength }
  return ROLES.map((role) => ({
    role,
    at:
      view === 'attack'
        ? ((role !== 'GK' && custom?.formation === formation ? custom.spots[role] : undefined) ??
          template('attack', role, formation))
        : worldToTeam(diamondAnchor(role, 1, worldBall, tactics), 1, COURT.halfWidth, COURT.halfLength),
  }))
}

function CourtLines() {
  const gh = COURT.goalHalfWidth
  const r = COURT.penaltyAreaRadius
  const top = W / 2 - gh
  const bottom = W / 2 + gh
  const area = (x0: number, s: 1 | -1) =>
    `M${x0},${top - r} A${r},${r} 0 0 ${s > 0 ? 1 : 0} ${x0 + s * r},${top} L${x0 + s * r},${bottom} ` +
    `A${r},${r} 0 0 ${s > 0 ? 1 : 0} ${x0},${bottom + r}`
  return (
    <g className="court-lines">
      <rect x={0} y={0} width={L} height={W} />
      <line x1={L / 2} y1={0} x2={L / 2} y2={W} />
      <circle cx={L / 2} cy={W / 2} r={3} />
      <path d={area(0, 1)} />
      <path d={area(L, -1)} />
      <rect className="court-goal" x={-1} y={top} width={1} height={gh * 2} />
      <rect className="court-goal" x={L} y={top} width={1} height={gh * 2} />
    </g>
  )
}

/**
 * Tactical editor (7.10): the human team's shape drawn on the court, live with the formation and pressing
 * height, and the player's own saved tactics (save the current settings into a slot, take a slot into
 * use). Every value is one the AI reads already (Tactics.ts); a running match gets a change as
 * `SetTactics`.
 */
export function TacticalEditor() {
  const t = useT()
  const q = useUi((s) => s.quickMatch)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  const slots = useUi((s) => s.tacticSlots)
  const saveSlot = useUi((s) => s.saveTacticSlot)
  const loadSlot = useUi((s) => s.loadTacticSlot)
  const [view, setView] = useState<View>('attack')
  const [selected, setSelected] = useState<OutfieldRole | null>(null)
  const setDuty = (role: OutfieldRole, d: Duty) => {
    const instructions = { ...q.instructions }
    if (d === 'normal') delete instructions[role]
    else instructions[role] = d
    setQuickMatch({ instructions })
  }
  const [names, setNames] = useState<string[]>(() =>
    Array.from({ length: TACTIC_SLOT_COUNT }, (_, i) => slots[i]?.name ?? ''),
  )
  const custom = q.customShape?.formation === q.formation ? q.customShape : null
  const spots = shapeSpots(view, q.formation, q.pressing, custom, q.pressTuning)
  // Dragging a player in the attack view: drawn live, stored on release (one `SetTactics` in a match).
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ role: OutfieldRole; at: TeamRelative; moved: boolean } | null>(null)
  const courtSpot = (e: PointerEvent): TeamRelative | null => {
    const m = svgRef.current?.getScreenCTM()?.inverse()
    if (!m) return null
    const x = m.a * e.clientX + m.c * e.clientY + m.e
    const y = m.b * e.clientX + m.d * e.clientY + m.f
    return {
      lateral: Math.max(-CUSTOM_SPOT.lateral, Math.min(CUSTOM_SPOT.lateral, (y / W) * 2 - 1)),
      depth: Math.max(CUSTOM_SPOT.minDepth, Math.min(CUSTOM_SPOT.maxDepth, x / L)),
    }
  }
  const startDrag = (role: OutfieldRole, at: TeamRelative, e: PointerEvent) => {
    setSelected(role)
    if (view !== 'attack') return
    svgRef.current?.setPointerCapture?.(e.pointerId)
    setDrag({ role, at, moved: false })
  }
  const moveDrag = (e: PointerEvent) => {
    if (!drag) return
    const at = courtSpot(e)
    if (at) setDrag({ ...drag, at, moved: true })
  }
  const endDrag = () => {
    if (drag?.moved)
      setQuickMatch({
        customShape: {
          formation: q.formation,
          spots: { ...custom?.spots, [drag.role]: { lateral: drag.at.lateral, depth: drag.at.depth } },
        },
      })
    setDrag(null)
  }
  const ball = toSvg({ lateral: 0, depth: view === 'attack' ? 0.6 : DEFEND_BALL_DEPTH })
  const pressX = blockTopOf({ pressing: q.pressing, pressTuning: q.pressTuning ?? undefined }) * L
  const tuning: PressTuning = q.pressTuning ?? { line: 0, engage: 0, off: [] }
  const setTuning = (change: Partial<PressTuning>) => {
    const next = { ...tuning, ...change }
    setQuickMatch({
      pressTuning: next.line === 0 && next.engage === 0 && next.off.length === 0 ? null : next,
    })
  }
  const slotName = (i: number) => names[i]?.trim() || `${t('editor.slot')} ${i + 1}`
  const dutyPicker = selected && (
    <div className="segmented" role="group" aria-label={t('editor.duty')}>
      {DUTIES.map((d) => (
        <button
          key={d}
          data-testid={`editor-duty-${d}`}
          className={(q.instructions[selected] ?? 'normal') === d ? 'active' : ''}
          title={t(`editor.duty.${d}.help`)}
          onClick={() => setDuty(selected, d)}
        >
          {t(`editor.duty.${d}`)}
        </button>
      ))}
    </div>
  )
  return (
    <div className="dialog-cols tactical-editor" data-testid="tactical-editor">
      <section className="dialog-section">
        <div className="segmented editor-view" role="group" aria-label={t('editor.view')}>
          {(['attack', 'defend'] as const).map((v) => (
            <button
              key={v}
              data-testid={`editor-view-${v}`}
              className={v === view ? 'active' : ''}
              onClick={() => setView(v)}
            >
              {t(`editor.view.${v}`)}
            </button>
          ))}
        </div>
        <div className="editor-controls">
          <div className="editor-field">
            <span className="col-heads">{t('setup.formation')}</span>
            <div className="segmented" role="group" aria-label={t('setup.formation')}>
              {FORMATIONS.map((f) => (
                <button
                  key={f}
                  data-testid={`editor-formation-${f}`}
                  className={f === q.formation ? 'active' : ''}
                  title={t(`setup.formation.${f}`)}
                  onClick={() => setQuickMatch({ formation: f })}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="editor-field">
            <span className="col-heads">{t('setup.pressing')}</span>
            <div className="segmented" role="group" aria-label={t('setup.pressing')}>
              {PRESSING_HEIGHTS.map((h) => (
                <button
                  key={h}
                  data-testid={`editor-pressing-${h}`}
                  className={h === q.pressing ? 'active' : ''}
                  onClick={() => setQuickMatch({ pressing: h })}
                >
                  {t(`setup.pressing.${h}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <svg
          ref={svgRef}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={() => setDrag(null)}
          className="editor-court"
          viewBox={`-1.5 -0.5 ${L + 3} ${W + 1}`}
          role="img"
          aria-label={t(`editor.view.${view}`)}
          data-testid="editor-court"
        >
          <CourtLines />
          {view === 'defend' && (
            <g className="press-line">
              <line x1={pressX} y1={0.3} x2={pressX} y2={W - 0.3} />
              <text x={pressX + 0.4} y={1.3}>
                {t('editor.pressLine')}
              </text>
            </g>
          )}
          <circle className={`editor-ball ${view}`} cx={ball.x} cy={ball.y} r={0.45} />
          {spots.map(({ role, at }) => {
            const p = toSvg(drag?.role === role ? drag.at : at)
            const duty = role === 'GK' ? 'normal' : (q.instructions[role] ?? 'normal')
            const outfield = role === 'GK' ? null : role
            return (
              <g
                key={role}
                className={`editor-player${role === selected ? ' selected' : ''}${outfield ? ' pickable' : ''}${
                  outfield && view === 'attack' ? ' draggable' : ''
                }`}
                data-testid={`editor-player-${role}`}
                onPointerDown={outfield ? (e) => startDrag(outfield, at, e) : undefined}
              >
                <title>{t(`role.${role}` as TranslationKey)}</title>
                {duty !== 'normal' && (
                  <path
                    className="duty-arrow"
                    d={
                      duty === 'getForward'
                        ? `M${p.x + 1.2},${p.y} h1.6 l-0.6,-0.5 m0.6,0.5 l-0.6,0.5`
                        : `M${p.x - 1.2},${p.y} h-1.6 l0.6,-0.5 m-0.6,0.5 l0.6,0.5`
                    }
                  />
                )}
                <circle cx={p.x} cy={p.y} r={1.05} />
                <text x={p.x} y={p.y + 0.32}>
                  {t(`editor.role.${role}` as TranslationKey)}
                </text>
              </g>
            )
          })}
        </svg>
        <div className="editor-under">
          {view === 'defend' && selected ? (
            <div className="editor-duty-inline">
              <span className="col-heads">
                {t('editor.duty')} · {t(`role.${selected}` as TranslationKey)}
              </span>
              {dutyPicker}
            </div>
          ) : (
            <p className="card-help">{t(`editor.hint.${view}`)}</p>
          )}
          {view === 'attack' && (
            <button
              className="link editor-reset"
              data-testid="editor-reset-shape"
              disabled={!custom}
              title={t('editor.resetShape.help')}
              onClick={() => setQuickMatch({ customShape: null })}
            >
              {t('editor.resetShape')}
            </button>
          )}
        </div>
      </section>

      <section className="dialog-section">
        {view === 'attack' ? (
          <div className="dialog-card editor-duty">
            <h3>
              {t('editor.duty')}
              {selected && <span className="card-sub">{t(`role.${selected}` as TranslationKey)}</span>}
            </h3>
            {selected ? (
              <>
                {dutyPicker}
                <p className="card-help">{t(`editor.duty.${q.instructions[selected] ?? 'normal'}.help`)}</p>
              </>
            ) : (
              <p className="card-help">{t('editor.pickPlayer')}</p>
            )}
          </div>
        ) : (
          <div className="dialog-card press-tuning" data-testid="press-tuning">
            <h3>{t('editor.press')}</h3>
            {(['line', 'engage'] as const).map((k) => (
              <label key={k} className="rotation-slider" title={t(`editor.press.${k}.help`)}>
                <span>{t(`editor.press.${k}`)}</span>
                <input
                  type="range"
                  min={-PRESS_TUNING_LIMIT[k]}
                  max={PRESS_TUNING_LIMIT[k]}
                  step={1}
                  data-testid={`press-${k}`}
                  value={tuning[k]}
                  onChange={(e) => setTuning({ [k]: Number(e.target.value) })}
                />
                <span className="rotation-value">{`${tuning[k] > 0 ? '+' : ''}${tuning[k]} m`}</span>
              </label>
            ))}
            <span className="col-heads">{t('editor.press.triggers')}</span>
            <div className="press-triggers">
              {PRESS_TRIGGER_KINDS.map((k) => (
                <label key={k} className="setup-check" title={t(`editor.trigger.${k}.help`)}>
                  <input
                    type="checkbox"
                    data-testid={`press-trigger-${k}`}
                    checked={!tuning.off.includes(k)}
                    onChange={(e) =>
                      setTuning({
                        off: e.target.checked ? tuning.off.filter((x) => x !== k) : [...tuning.off, k],
                      })
                    }
                  />
                  <span>{t(`editor.trigger.${k}`)}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="dialog-card">
          <h3>{t('editor.slots')}</h3>
          {Array.from({ length: TACTIC_SLOT_COUNT }, (_, i) => {
            const slot = slots[i]
            return (
              <div key={i} className="tactic-slot" data-testid={`tactic-slot-${i}`}>
                <input
                  type="text"
                  maxLength={TACTIC_NAME_MAX}
                  value={names[i] ?? ''}
                  placeholder={`${t('editor.slot')} ${i + 1}`}
                  aria-label={`${t('editor.slot')} ${i + 1}`}
                  data-testid={`tactic-slot-${i}-name`}
                  onChange={(e) => setNames(names.map((n, k) => (k === i ? e.target.value : n)))}
                />
                <button data-testid={`tactic-slot-${i}-save`} onClick={() => saveSlot(i, slotName(i))}>
                  {t('editor.save')}
                </button>
                <button
                  className={slot ? 'load' : ''}
                  data-testid={`tactic-slot-${i}-load`}
                  disabled={!slot}
                  onClick={() => loadSlot(i)}
                >
                  {t('editor.load')}
                </button>
                <span className={slot ? 'tactic-slot-summary' : 'tactic-slot-summary empty'}>
                  {slot
                    ? `${slot.formation} · ${t(`setup.pressing.${slot.pressing}`)} · ${
                        slot.rotation.preset
                          ? t(`rot.preset.${slot.rotation.preset}` as TranslationKey)
                          : t('rot.custom')
                      }`
                    : t('editor.empty')}
                </span>
              </div>
            )
          })}
          {view === 'attack' && <p className="card-help">{t('editor.slotsHint')}</p>}
        </div>
      </section>
    </div>
  )
}
