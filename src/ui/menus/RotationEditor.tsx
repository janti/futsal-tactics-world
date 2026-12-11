import { useRef, useState, type PointerEvent } from 'react'
import type { TranslationKey } from '../../localization/i18n'
import {
  CUSTOM_ROTATION_IDS,
  FORMATIONS,
  OUTFIELD_ROLES,
  ROTATION_LIMIT,
  ROUTINE_MAX_MOVES,
  type CustomRotation,
  type CustomRotationId,
  type Formation,
  type RotationSpot,
} from '../../simulation/Tactics'
import {
  FORMATION_PATTERNS,
  TWEAK_LIMIT,
  type PatternKind,
  type RotationTweak,
} from '../../ai/team/rotationLibrary'
import { SCENARIOS, type ScenarioId } from '../../lab/scenarios'
import { useUi } from '../store'
import { ROTATION_TEMPLATES } from './rotationTemplates'
import { useT } from '../useT'
import { DialogTabs } from './DialogTabs'

const FORMATION_TABS = FORMATIONS.map((f) => ({ id: f, label: `rotEdit.formation.${f}` as TranslationKey }))
const DEPTH = 30 // how far from the goal attacked the court is shown (m)

/** A first draft per formation (slots in role order: fixo, left ala, right ala, pivot). */
function draft(f: Formation): CustomRotation {
  const sl = (x: number, d: number, path: [number, number][] = [], at = 0) => ({
    start: { x, d },
    path: path.map(([px, pd]) => ({ x: px, d: pd })),
    at,
  })
  if (f === '4-0')
    return {
      name: '',
      slots: [
        sl(-3, 25, [
          [1, 20],
          [5, 13],
        ]),
        sl(-8, 22),
        sl(8, 22, [[8, 15]], 0.4),
        sl(3, 25, [[0, 23]], 0.6),
      ],
      trigger: { from: 0, to: 3 },
      passes: [0],
    }
  if (f === '2-2')
    return {
      name: '',
      slots: [sl(-4, 26), sl(-5, 14), sl(5, 14, [[2, 9]], 0.3), sl(4, 26, [[6, 21]])],
      trigger: { from: 0, to: 3 },
      passes: [2],
    }
  return {
    name: '',
    slots: [
      sl(0, 27, [
        [4, 23],
        [7, 16],
      ]),
      sl(-7, 25, [[-1, 27]], 0.3),
      sl(7, 25, [[3, 24]], 0.2),
      sl(0, 12),
    ],
    trigger: { from: 0, to: 2 },
    passes: [0],
  }
}

/** The start spot (`move` -1) or one of the moves of a man. */
type Handle = { slot: number; move: number }

const clampSpot = (s: RotationSpot): RotationSpot => ({
  x: Math.round(Math.max(-ROTATION_LIMIT.x, Math.min(ROTATION_LIMIT.x, s.x)) * 10) / 10,
  d: Math.round(Math.max(ROTATION_LIMIT.dMin, Math.min(ROTATION_LIMIT.dMax, s.d)) * 10) / 10,
})

/**
 * Own rotations (Tactical Lab, 7.10e3b): the attacking half with the four outfield men of a formation;
 * drag each from his start spot along up to three moves, give each the moment he goes, pick the pass
 * that starts it and the passes after it. Saved as Own 1-3 of the formation, picked for matches in the
 * tactics menu and tried here in the Lab.
 */
export function RotationEditor() {
  const t = useT()
  const rotations = useUi((s) => s.quickMatch.customRotations)
  const startFormation = useUi((s) => s.lab?.formation ?? '3-1')
  const saveRotation = useUi((s) => s.saveCustomRotation)
  const tryRotation = useUi((s) => s.tryOwnRotation)
  const close = useUi((s) => s.setRotationEditor)
  const [formation, setFormation] = useState<Formation>(startFormation)
  const [id, setId] = useState<CustomRotationId>('own1')
  const [rot, setRot] = useState<CustomRotation>(
    () => rotations[startFormation]?.own1 ?? draft(startFormation),
  )
  const [handle, setHandle] = useState<Handle | null>(null)
  // Own rotations, or the tweaks of the library's (`library`).
  const [mode, setMode] = useState<'own' | 'library'>('own')
  const svgRef = useRef<SVGSVGElement>(null)
  const saved = rotations[formation]?.[id]
  /** A library rotation drawn into the open own rotation, under its own name (still to be saved). */
  const copyAsBase = (k: PatternKind) => {
    setRot({ ...ROTATION_TEMPLATES[k], name: t(`setup.pattern.${k}`).slice(0, ROTATION_LIMIT.name) })
    setMode('own')
  }

  const open = (f: Formation, i: CustomRotationId) => {
    setFormation(f)
    setId(i)
    setRot(rotations[f]?.[i] ?? draft(f))
  }
  const roleName = (k: number) => t(`rotEdit.role.${OUTFIELD_ROLES[k]!}` as TranslationKey)
  const fromPointer = (e: PointerEvent): RotationSpot | null => {
    const m = svgRef.current?.getScreenCTM()?.inverse()
    if (!m) return null
    return clampSpot({
      x: m.a * e.clientX + m.c * e.clientY + m.e,
      d: m.b * e.clientX + m.d * e.clientY + m.f,
    })
  }
  const setSlot = (k: number, patch: Partial<CustomRotation['slots'][number]>) =>
    setRot({ ...rot, slots: rot.slots.map((s, i) => (i === k ? { ...s, ...patch } : s)) })
  const move = (e: PointerEvent) => {
    if (!handle) return
    const at = fromPointer(e)
    if (!at) return
    const h = handle
    const s = rot.slots[h.slot]!
    if (h.move < 0) setSlot(h.slot, { start: at })
    else setSlot(h.slot, { path: s.path.map((q, k) => (k === h.move ? at : q)) })
  }
  const grab = (h: Handle) => (e: PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId)
    setHandle(h)
  }
  const addMove = (k: number) => {
    const s = rot.slots[k]!
    const from = s.path[s.path.length - 1] ?? s.start
    setSlot(k, { path: [...s.path, clampSpot({ x: from.x * 0.7, d: from.d - 4 })] })
  }
  const setTrigger = (patch: Partial<CustomRotation['trigger']>) => {
    const trigger = { ...rot.trigger, ...patch }
    if (trigger.from === trigger.to) return
    // The passes after it go on from the new receiver: those that no longer can are cut.
    const passes: number[] = []
    let holder = trigger.to
    for (const k of rot.passes) {
      if (k === holder) break
      passes.push(k)
      holder = k
    }
    setRot({ ...rot, trigger, passes })
  }
  const holderBefore = (i: number) => (i === 0 ? rot.trigger.to : rot.passes[i - 1]!)
  const setPass = (i: number, k: number) => {
    const passes = [...rot.passes.slice(0, i), k]
    // (The next one may not go back to the same man.)
    for (const n of rot.passes.slice(i + 1)) {
      if (n === passes[passes.length - 1]) break
      passes.push(n)
    }
    setRot({ ...rot, passes })
  }
  const addPass = () => {
    const holder = holderBefore(rot.passes.length)
    setRot({ ...rot, passes: [...rot.passes, [0, 1, 2, 3].find((k) => k !== holder)!] })
  }
  const name = (i: CustomRotationId) =>
    rotations[formation]?.[i]?.name || t('setup.pattern.own', { n: Number(i.slice(3)) })
  const manSelect = (value: number, onChange: (k: number) => void, testId: string, skip?: number) => (
    <select data-testid={testId} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {[0, 1, 2, 3].map((k) => (
        <option key={k} value={k} disabled={k === skip}>
          {k + 1} {roleName(k)}
        </option>
      ))}
    </select>
  )

  return (
    <div className="pause-overlay" data-testid="rotation-editor" data-menu>
      <div className="dialog routine-editor rotation-editor">
        <header className="dialog-header">
          <h2>{t('rotEdit.title')}</h2>
          <div className="segmented rotation-mode" role="group" aria-label={t('rotEdit.mode')}>
            {(['own', 'library'] as const).map((m) => (
              <button
                key={m}
                data-testid={`rotation-mode-${m}`}
                className={m === mode ? 'active' : ''}
                onClick={() => setMode(m)}
              >
                {t(`rotEdit.mode.${m}`)}
              </button>
            ))}
          </div>
        </header>
        <DialogTabs
          tabs={FORMATION_TABS}
          value={formation}
          onChange={(f) => open(f, id)}
          testId="rotation-formation"
        />

        {mode === 'library' ? (
          <LibraryTweaks formation={formation} onCopy={copyAsBase} onClose={() => close(false)} />
        ) : (
          <>
            <div className="dialog-body">
              <div className="dialog-cols routine-cols rotation-cols">
                <div className="dialog-section editor-left">
                  <svg
                    ref={svgRef}
                    className="routine-court rotation-court"
                    viewBox={`-10.6 -1.6 21.2 ${DEPTH + 2.2}`}
                    data-testid="rotation-court"
                    onPointerMove={move}
                    onPointerUp={() => setHandle(null)}
                    onPointerCancel={() => setHandle(null)}
                  >
                    <CourtLines />
                    {(() => {
                      // The drawn passes as arrows from man to man (the trigger first, from the start spots).
                      const end = (k: number) => {
                        const s = rot.slots[k]!
                        return s.path[s.path.length - 1] ?? s.start
                      }
                      const lines = [
                        { a: rot.slots[rot.trigger.from]!.start, b: rot.slots[rot.trigger.to]!.start },
                      ]
                      rot.passes.forEach((k, i) => lines.push({ a: end(holderBefore(i)), b: end(k) }))
                      return lines.map((l, i) => (
                        <line key={i} className="rotation-pass" x1={l.a.x} y1={l.a.d} x2={l.b.x} y2={l.b.d} />
                      ))
                    })()}
                    {rot.slots.map((s, k) => {
                      const pts = [s.start, ...s.path]
                      return (
                        <g key={k} className={`routine-man m${k}`}>
                          <polyline
                            className="routine-path"
                            points={pts.map((q) => `${q.x},${q.d}`).join(' ')}
                          />
                          {s.path.map((q, i) => (
                            <g
                              key={i}
                              data-testid={`rotation-to-${k}-${i}`}
                              onPointerDown={grab({ slot: k, move: i })}
                            >
                              <circle className="routine-to" cx={q.x} cy={q.d} r={0.7} />
                              <text className="routine-move-no" x={q.x} y={q.d + 0.22}>
                                {i + 1}
                              </text>
                            </g>
                          ))}
                          <g data-testid={`rotation-start-${k}`} onPointerDown={grab({ slot: k, move: -1 })}>
                            <circle className="routine-start" cx={s.start.x} cy={s.start.d} r={0.9} />
                            <text x={s.start.x} y={s.start.d + 0.3}>
                              {k + 1}
                            </text>
                          </g>
                        </g>
                      )
                    })}
                  </svg>
                  <ol className="editor-how card-help">
                    <li>{t('rotEdit.how1')}</li>
                    <li>{t('rotEdit.how2')}</li>
                    <li>{t('rotEdit.how3')}</li>
                  </ol>
                </div>

                <section className="dialog-section">
                  <div className="dialog-card">
                    <div className="segmented" role="group" aria-label={t('rotEdit.slot')}>
                      {CUSTOM_ROTATION_IDS.map((i) => (
                        <button
                          key={i}
                          data-testid={`rotation-slot-${i}`}
                          className={i === id ? 'active' : ''}
                          onClick={() => open(formation, i)}
                        >
                          {name(i)}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      maxLength={ROTATION_LIMIT.name}
                      value={rot.name}
                      placeholder={t('setup.pattern.own', { n: Number(id.slice(3)) })}
                      aria-label={t('routine.name')}
                      data-testid="rotation-name"
                      onChange={(e) => setRot({ ...rot, name: e.target.value })}
                    />
                    <label className="rotation-copy" title={t('rotEdit.copy.help')}>
                      <span>{t('rotEdit.copy')}</span>
                      <select
                        data-testid="rotation-copy"
                        value=""
                        onChange={(e) => e.target.value && copyAsBase(e.target.value as PatternKind)}
                      >
                        <option value="">{t('rotEdit.copy.pick')}</option>
                        {FORMATION_PATTERNS[formation].map((k) => (
                          <option key={k} value={k}>
                            {t(`setup.pattern.${k}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="dialog-card">
                    <div className="routine-row routine-head col-heads" aria-hidden>
                      <span />
                      <span>{t('rotEdit.player')}</span>
                      <span title={t('rotEdit.at.help')}>{t('routine.at')}</span>
                      <span title={t('routine.moves.help')}>{t('routine.moves')}</span>
                    </div>
                    {rot.slots.map((s, k) => (
                      <div key={k} className={`routine-row m${k}`}>
                        <span className="routine-dot">{k + 1}</span>
                        <span className="rotation-role">{roleName(k)}</span>
                        <label className="routine-at" title={t('rotEdit.at.help')}>
                          <input
                            type="range"
                            min={0}
                            max={ROTATION_LIMIT.at}
                            step={0.1}
                            data-testid={`rotation-at-${k}`}
                            value={s.at}
                            onChange={(e) => setSlot(k, { at: Number(e.target.value) })}
                          />
                          <span>{s.at.toFixed(1)} s</span>
                        </label>
                        <span className="routine-moves" title={t('routine.moves.help')}>
                          <button
                            data-testid={`rotation-remove-${k}`}
                            aria-label={t('routine.moves.remove')}
                            disabled={s.path.length === 0}
                            onClick={() => setSlot(k, { path: s.path.slice(0, -1) })}
                          >
                            −
                          </button>
                          <span data-testid={`rotation-moves-${k}`}>{s.path.length}</span>
                          <button
                            data-testid={`rotation-add-${k}`}
                            aria-label={t('routine.moves.add')}
                            disabled={s.path.length >= ROUTINE_MAX_MOVES}
                            onClick={() => addMove(k)}
                          >
                            +
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="dialog-card">
                    <h3>{t('rotEdit.passes')}</h3>
                    <div className="rotation-passes">
                      <span>{t('rotEdit.trigger')}</span>
                      {manSelect(
                        rot.trigger.from,
                        (k) => setTrigger({ from: k }),
                        'rotation-trigger-from',
                        rot.trigger.to,
                      )}
                      <span>→</span>
                      {manSelect(
                        rot.trigger.to,
                        (k) => setTrigger({ to: k }),
                        'rotation-trigger-to',
                        rot.trigger.from,
                      )}
                    </div>
                    <div className="rotation-passes">
                      <span>{t('rotEdit.then')}</span>
                      {rot.passes.map((k, i) => (
                        <span key={i} className="rotation-pass-step">
                          <span>→</span>
                          {manSelect(k, (n) => setPass(i, n), `rotation-pass-${i}`, holderBefore(i))}
                        </span>
                      ))}
                      <span className="routine-moves">
                        <button
                          data-testid="rotation-pass-remove"
                          aria-label={t('rotEdit.pass.remove')}
                          disabled={rot.passes.length === 0}
                          onClick={() => setRot({ ...rot, passes: rot.passes.slice(0, -1) })}
                        >
                          −
                        </button>
                        <button
                          data-testid="rotation-pass-add"
                          aria-label={t('rotEdit.pass.add')}
                          disabled={rot.passes.length >= ROTATION_LIMIT.passes}
                          onClick={addPass}
                        >
                          +
                        </button>
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
            <footer className="dialog-actions">
              <button data-testid="rotation-close" onClick={() => close(false)}>
                {t('routine.close')}
              </button>
              <div className="routine-actions">
                <button
                  className="danger"
                  data-testid="rotation-delete"
                  disabled={!saved}
                  onClick={() => {
                    saveRotation(formation, id, null)
                    setRot(draft(formation))
                  }}
                >
                  {t('routine.delete')}
                </button>
                <button data-testid="rotation-save" onClick={() => saveRotation(formation, id, rot)}>
                  {t('editor.save')}
                </button>
                <button
                  className="primary"
                  data-testid="rotation-try"
                  onClick={() => {
                    saveRotation(formation, id, rot)
                    tryRotation(formation, id)
                  }}
                >
                  {t('routine.try')}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}

const NO_TWEAK: RotationTweak = { depth: 0, width: 0, delay: 0 }

/**
 * The library's rotations of the formation with the player's tweaks (7.10e3b2): how much further up and
 * wider their runs end and how much later they start. The planners still decide when they fit; the
 * drawing shows the rotation from the Lab scenario's spots with the tweak.
 */
function LibraryTweaks(props: {
  formation: Formation
  onCopy: (k: PatternKind) => void
  onClose: () => void
}) {
  const t = useT()
  const rotation = useUi((s) => s.quickMatch.rotation)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  const setLab = useUi((s) => s.setLab)
  const kinds = FORMATION_PATTERNS[props.formation]
  const [picked, setPicked] = useState<PatternKind>(kinds[0]!)
  const kind = kinds.includes(picked) ? picked : kinds[0]!
  const tw = rotation.tweaks?.[kind] ?? NO_TWEAK
  const setTweak = (patch: Partial<RotationTweak>) => {
    const next = { ...tw, ...patch }
    const tweaks = { ...rotation.tweaks }
    if (next.depth || next.width || next.delay) tweaks[kind] = next
    else delete tweaks[kind]
    setQuickMatch({ rotation: { ...rotation, tweaks } })
  }
  const hasScenario = kind in SCENARIOS
  // The drawing: the runs (every mover but the receiver of its pass) end where the tweak puts them.
  const tpl = ROTATION_TEMPLATES[kind]
  const shown = tpl.slots.map((s, k) => {
    if (k === tpl.trigger.to || !s.path.length) return s
    const path = s.path.map((q, i) =>
      i === s.path.length - 1
        ? { x: Math.sign(q.x || 1) * Math.max(0, Math.abs(q.x) + tw.width), d: q.d - tw.depth }
        : q,
    )
    return { ...s, path }
  })
  const slider = (key: keyof RotationTweak, lo: number, hi: number, unit: string) => (
    <label className="routine-at tweak-slider">
      <span className="tweak-name">{t(`rotEdit.tweak.${key}`)}</span>
      <input
        type="range"
        min={lo}
        max={hi}
        step={0.5}
        data-testid={`tweak-${key}`}
        value={tw[key]}
        onChange={(e) => setTweak({ [key]: Number(e.target.value) })}
      />
      <span>
        {tw[key] > 0 && key !== 'delay' ? '+' : ''}
        {tw[key].toFixed(1)} {unit}
      </span>
    </label>
  )
  return (
    <>
      <div className="dialog-body">
        <div className="dialog-cols routine-cols rotation-cols">
          <div className="dialog-section editor-left">
            <svg className="routine-court rotation-court" viewBox={`-10.6 -1.6 21.2 ${DEPTH + 2.2}`}>
              <CourtLines />
              {shown.map((s, k) => {
                const pts = [s.start, ...s.path]
                return (
                  <g key={k} className={`routine-man m${k}`}>
                    <polyline className="routine-path" points={pts.map((q) => `${q.x},${q.d}`).join(' ')} />
                    {s.path.map((q, i) => (
                      <circle key={i} className="routine-to" cx={q.x} cy={q.d} r={0.6} />
                    ))}
                    <circle className="routine-start" cx={s.start.x} cy={s.start.d} r={0.9} />
                    <text x={s.start.x} y={s.start.d + 0.3}>
                      {k + 1}
                    </text>
                  </g>
                )
              })}
            </svg>
            <p className="card-help">{t('rotEdit.library.help')}</p>
          </div>
          <section className="dialog-section">
            <div className="dialog-card">
              <div className="segmented tweak-kinds" role="group" aria-label={t('rotEdit.mode.library')}>
                {kinds.map((k) => (
                  <button
                    key={k}
                    data-testid={`tweak-kind-${k}`}
                    className={k === kind ? 'active' : ''}
                    onClick={() => setPicked(k)}
                  >
                    {t(`setup.pattern.${k}`)}
                    {rotation.tweaks?.[k] ? ' •' : ''}
                  </button>
                ))}
              </div>
            </div>
            <div className="dialog-card">
              <h3>{t('rotEdit.tweak.title')}</h3>
              {slider('depth', -TWEAK_LIMIT.depth, TWEAK_LIMIT.depth, 'm')}
              {slider('width', -TWEAK_LIMIT.width, TWEAK_LIMIT.width, 'm')}
              {slider('delay', 0, TWEAK_LIMIT.delay, 's')}
              <p className="card-help">{t('rotEdit.tweak.help')}</p>
              <button data-testid="tweak-reset" disabled={tw === NO_TWEAK} onClick={() => setTweak(NO_TWEAK)}>
                {t('rotEdit.tweak.reset')}
              </button>
            </div>
          </section>
        </div>
      </div>
      <footer className="dialog-actions">
        <button data-testid="rotation-close" onClick={props.onClose}>
          {t('routine.close')}
        </button>
        <div className="routine-actions">
          <button data-testid="tweak-copy" onClick={() => props.onCopy(kind)}>
            {t('rotEdit.tweak.copy')}
          </button>
          <button
            className="primary"
            data-testid="tweak-try"
            disabled={!hasScenario}
            title={hasScenario ? undefined : t('rotEdit.tweak.noLab')}
            onClick={() => {
              setLab({ scenario: kind as ScenarioId })
              props.onClose()
            }}
          >
            {t('rotEdit.tweak.try')}
          </button>
        </div>
      </footer>
    </>
  )
}

/** The attacking half's lines (goal at the top, halfway at 20 m). */
function CourtLines() {
  const r = 6
  return (
    <g className="court-lines">
      <rect x={-10} y={0} width={20} height={DEPTH} />
      <line x1={-10} y1={20} x2={10} y2={20} />
      <circle cx={0} cy={20} r={3} />
      <path d={`M${-1.5 - r},0 A${r},${r} 0 0 0 -1.5,${r} L1.5,${r} A${r},${r} 0 0 0 ${1.5 + r},0`} />
      <circle cx={0} cy={6} r={0.12} />
      <circle cx={0} cy={10} r={0.12} />
      <rect className="court-goal" x={-1.5} y={-1} width={3} height={1} />
    </g>
  )
}
