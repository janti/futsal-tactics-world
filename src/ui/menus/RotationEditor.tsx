import { useRef, useState, type PointerEvent } from 'react'
import type { TranslationKey } from '../../localization/i18n'
import {
  CUSTOM_ROTATION_IDS,
  FORMATIONS,
  OUTFIELD_ROLES,
  ROTATION_LIMIT,
  ROTATION_MAX_MOVES,
  SITUATION_IDS,
  type CustomRotation,
  type CustomRotationId,
  type DrawnMove,
  type Formation,
  type RotationSpot,
  type SituationId,
} from '../../simulation/Tactics'
import {
  FORMATION_PATTERNS,
  PATTERN_KINDS,
  TWEAK_LIMIT,
  type PatternKind,
  type RotationTweak,
} from '../../ai/team/rotationLibrary'
import { SCENARIOS, type ScenarioId } from '../../lab/scenarios'
import { ROTATION_TEMPLATES, drawingScenario, scenarioOpponents, situationDrawing } from '../../lab/drawings'
import { savedDrawing, useUi, type DrawingRef } from '../store'
import { useT } from '../useT'
import { DialogTabs } from './DialogTabs'

const FORMATION_TABS = FORMATIONS.map((f) => ({ id: f, label: `rotEdit.formation.${f}` as TranslationKey }))
const DEPTH = 30 // how far from the goal attacked the court is shown (m)
/** Situations start further back (a breakaway's last man, a build-up from the own half). */
const SITUATION_DEPTH = 36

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

/** The start spot (`move` -1) or one of the moves of a man; `opponent`: a defender's spot. */
type Handle = { slot: number; move: number; opponent?: boolean }
type Mode = 'own' | 'library' | 'situation'

const isPattern = (id: string): id is PatternKind => (PATTERN_KINDS as readonly string[]).includes(id)
const modeOf = (ref: DrawingRef): Mode =>
  ref.group === 'situations' ? 'situation' : isPattern(ref.id) ? 'library' : 'own'

/** The original of a drawing: the library's, or a first draft of an own rotation. */
function originalOf(ref: DrawingRef): CustomRotation {
  if (ref.group === 'situations') return situationDrawing(ref.id as SituationId)
  return isPattern(ref.id) ? ROTATION_TEMPLATES[ref.id] : draft(ref.group)
}

/** A drawing with the opponents of its Lab scenario where it has none of its own. */
const withOpponents = (ref: DrawingRef, r: CustomRotation): CustomRotation => ({
  ...r,
  opponents: r.opponents ?? scenarioOpponents(drawingScenario(ref.group, ref.id)),
})

/** The passes with every one that goes to the man who already has the ball left out. */
function chain(holder: number, passes: readonly number[]): number[] {
  const out: number[] = []
  for (const k of passes) {
    if (k === holder) continue
    out.push(k)
    holder = k
  }
  return out
}

/**
 * The rotation editor (Tactical Lab, 7.10e3b): the attacking half with the four outfield men and the
 * opponents; drag each from his start spot along up to five moves, give each move its moment, pick the
 * passes. For own rotations (Own 1-3 of a formation), the player's versions of the library's rotations
 * (played in their place until reset) and of the Lab's situations.
 */
export function RotationEditor() {
  const t = useT()
  const rotations = useUi((s) => s.quickMatch.customRotations)
  const startFormation = useUi((s) => s.lab?.formation ?? '3-1')
  const startItem = useUi((s) => s.rotationEditorItem)
  const saveRotation = useUi((s) => s.saveCustomRotation)
  const tryRotation = useUi((s) => s.tryOwnRotation)
  const close = useUi((s) => s.setRotationEditor)
  const load = (r: DrawingRef) => withOpponents(r, savedDrawing(rotations, r) ?? originalOf(r))
  const [ref, setRef] = useState<DrawingRef>(() => startItem ?? { group: startFormation, id: 'own1' })
  const [rot, setRot] = useState<CustomRotation>(() => load(ref))
  const [handle, setHandle] = useState<Handle | null>(null)
  /** The man whose moves are listed. */
  const [man, setMan] = useState(0)
  /** The library's rotations with their tweaks, before one is opened for drawing. */
  const [browsing, setBrowsing] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const saved = savedDrawing(rotations, ref)
  const mode = browsing ? 'library' : modeOf(ref)
  const situation = ref.group === 'situations'
  const formation: Formation = situation ? startFormation : (ref.group as Formation)
  const depth = situation ? SITUATION_DEPTH : DEPTH
  const ballMan = rot.trigger.to
  const opponents = rot.opponents ?? []

  const open = (next: DrawingRef) => {
    setRef(next)
    setRot(load(next))
    setMan(0)
    setBrowsing(false)
  }
  const setMode = (m: Mode) => {
    if (m === 'library') setBrowsing(true)
    else if (m === 'situation') open({ group: 'situations', id: 'twoVOne' })
    else open({ group: formation, id: 'own1' })
  }
  /** A library rotation drawn into the first own rotation, under its own name (still to be saved). */
  const copyAsBase = (k: PatternKind) => {
    const own = mode === 'own' ? ref : { group: formation, id: 'own1' as const }
    const base = savedDrawing(rotations, { group: formation, id: k }) ?? ROTATION_TEMPLATES[k]
    const opp = base.opponents ?? scenarioOpponents(drawingScenario(formation, k))
    setRef(own)
    setBrowsing(false)
    setRot({ ...base, opponents: opp, name: t(`setup.pattern.${k}`).slice(0, ROTATION_LIMIT.name) })
  }

  const clampSpot = (s: RotationSpot): RotationSpot => ({
    x: Math.round(Math.max(-ROTATION_LIMIT.x, Math.min(ROTATION_LIMIT.x, s.x)) * 10) / 10,
    d: Math.round(Math.max(ROTATION_LIMIT.dMin, Math.min(depth, s.d)) * 10) / 10,
  })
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
  const setMove = (k: number, i: number, patch: Partial<DrawnMove>) =>
    setSlot(k, { path: rot.slots[k]!.path.map((q, n) => (n === i ? { ...q, ...patch } : q)) })
  const move = (e: PointerEvent) => {
    if (!handle) return
    const at = fromPointer(e)
    if (!at) return
    const h = handle
    if (h.opponent) setRot({ ...rot, opponents: opponents.map((o, k) => (k === h.slot ? at : o)) })
    else if (h.move < 0) setSlot(h.slot, { start: at })
    else setMove(h.slot, h.move, at)
  }
  const grab = (h: Handle) => (e: PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId)
    setHandle(h)
    if (!h.opponent) setMan(h.slot)
  }
  const addMove = (k: number) => {
    const s = rot.slots[k]!
    const last = s.path[s.path.length - 1]
    const from = last ?? s.start
    const next = clampSpot({ x: from.x * 0.7, d: from.d - 4 })
    setSlot(k, { path: [...s.path, last?.after ? { ...next, after: last.after } : next] })
    setMan(k)
  }
  const removeMove = (k: number, i: number) =>
    setSlot(k, { path: rot.slots[k]!.path.filter((_, n) => n !== i) })
  /** New passes (or another start of the chain): moves that wait for a pass no longer there wait for the last. */
  const setPasses = (passes: number[], trigger = rot.trigger) => {
    const next = chain(trigger.to, passes).slice(0, ROTATION_LIMIT.passes)
    setRot({
      ...rot,
      trigger,
      passes: next,
      slots: rot.slots.map((s) => ({
        ...s,
        path: s.path.map((q) => ({ ...q, after: q.after ? Math.min(q.after, next.length) : undefined })),
      })),
    })
  }
  const setTrigger = (patch: Partial<CustomRotation['trigger']>) => {
    const trigger = { ...rot.trigger, ...patch }
    if (trigger.from !== trigger.to) setPasses(rot.passes, trigger)
  }
  const inPlay = [0, 1, 2, 3].filter((k) => !rot.slots[k]!.out)
  const holderBefore = (i: number) => (i === 0 ? rot.trigger.to : rot.passes[i - 1]!)
  const setPass = (i: number, k: number) => setPasses(rot.passes.map((n, m) => (m === i ? k : n)))
  const addPass = () => {
    const holder = holderBefore(rot.passes.length)
    const to = inPlay.find((k) => k !== holder)
    if (to !== undefined) setPasses([...rot.passes, to])
  }
  const movePass = (i: number) => {
    const next = [...rot.passes]
    ;[next[i - 1], next[i]] = [next[i]!, next[i - 1]!]
    setPasses(next)
  }
  /** A man in or out of a situation (the man on the ball always plays). */
  const togglePlayer = (k: number) => {
    const out = !rot.slots[k]!.out
    const passes = out ? rot.passes.filter((n) => n !== k) : rot.passes
    setRot({
      ...rot,
      passes: chain(ballMan, passes),
      slots: rot.slots.map((s, i) => (i === k ? { ...s, out: out || undefined } : s)),
    })
  }
  const toggleOpponent = (k: number) =>
    setRot({
      ...rot,
      opponents: opponents.map((o, i) => (i !== k ? o : o ? null : { x: (k - 1.5) * 4, d: 14 })),
    })
  /** What a pass is called in the list of a man's moves: its number, the starting pass first. */
  const passNo = (i: number) => (situation ? i : i + 1)
  const ownName = (i: CustomRotationId) =>
    rotations[formation]?.[i]?.name || t('setup.pattern.own', { n: Number(i.slice(3)) })
  const situationName = (i: SituationId) => t(`scenario.${i}` as TranslationKey)
  const edited = (r: DrawingRef) => (savedDrawing(rotations, r) ? ' ✎' : '')
  const manSelect = (value: number, onChange: (k: number) => void, testId: string, skip?: number) => (
    <select data-testid={testId} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {inPlay.map((k) => (
        <option key={k} value={k} disabled={k === skip}>
          {k + 1} {roleName(k)}
        </option>
      ))}
    </select>
  )
  const store = () => saveRotation(ref, rot)
  const shownMan = rot.slots[man]!

  return (
    <div className="pause-overlay" data-testid="rotation-editor" data-menu>
      <div className="dialog routine-editor rotation-editor">
        <header className="dialog-header">
          <h2>{t('rotEdit.title')}</h2>
          <div className="segmented rotation-mode" role="group" aria-label={t('rotEdit.mode')}>
            {(['own', 'library', 'situation'] as const).map((m) => (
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
        {(browsing || !situation) && (
          <DialogTabs
            tabs={FORMATION_TABS}
            value={formation}
            onChange={(f) => {
              const keep = !isPattern(ref.id) || FORMATION_PATTERNS[f].includes(ref.id)
              const next = { group: f, id: situation || !keep ? ('own1' as const) : ref.id }
              const library = mode === 'library'
              open(library && !keep ? { group: f, id: FORMATION_PATTERNS[f][0]! } : next)
              if (browsing) setBrowsing(true)
            }}
            testId="rotation-formation"
          />
        )}

        {browsing ? (
          <LibraryTweaks
            formation={formation}
            onCopy={copyAsBase}
            onEdit={(k) => open({ group: formation, id: k })}
            onClose={() => close(false)}
          />
        ) : (
          <>
            <div className="dialog-body">
              <div className="dialog-cols routine-cols rotation-cols">
                <div className="dialog-section editor-left">
                  <svg
                    ref={svgRef}
                    className="routine-court rotation-court"
                    viewBox={`-10.6 -1.6 21.2 ${depth + 2.2}`}
                    data-testid="rotation-court"
                    onPointerMove={move}
                    onPointerUp={() => setHandle(null)}
                    onPointerCancel={() => setHandle(null)}
                  >
                    <CourtLines depth={depth} />
                    <PassLines rot={rot} situation={situation} passNo={passNo} />
                    {opponents.map(
                      (o, k) =>
                        o && (
                          <g
                            key={`o${k}`}
                            className="routine-man opponent"
                            data-testid={`rotation-opponent-${k}`}
                            onPointerDown={grab({ slot: k, move: -1, opponent: true })}
                          >
                            <circle className="routine-start" cx={o.x} cy={o.d} r={0.8} />
                            <text x={o.x} y={o.d + 0.3}>
                              {k + 1}
                            </text>
                          </g>
                        ),
                    )}
                    {rot.slots.map((s, k) => {
                      if (s.out) return null
                      const pts = [s.start, ...s.path]
                      return (
                        <g key={k} className={`routine-man m${k}${k === man ? '' : ' faded'}`}>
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
                          {situation && k === ballMan && (
                            <circle
                              className="routine-ball"
                              cx={s.start.x + 0.8}
                              cy={s.start.d - 0.8}
                              r={0.35}
                            />
                          )}
                        </g>
                      )
                    })}
                  </svg>
                  <details className="rotation-how card-help">
                    <summary>{t('rotEdit.how')}</summary>
                    <ol className="editor-how card-help">
                      <li>{t('rotEdit.how1')}</li>
                      <li>{t('rotEdit.how2')}</li>
                      <li>{t(situation ? 'rotEdit.how3.situation' : 'rotEdit.how3')}</li>
                    </ol>
                  </details>
                </div>

                <section className="dialog-section">
                  <div className="dialog-card">
                    {mode === 'own' && (
                      <>
                        <div className="segmented" role="group" aria-label={t('rotEdit.slot')}>
                          {CUSTOM_ROTATION_IDS.map((i) => (
                            <button
                              key={i}
                              data-testid={`rotation-slot-${i}`}
                              className={i === ref.id ? 'active' : ''}
                              onClick={() => open({ group: formation, id: i })}
                            >
                              {ownName(i)}
                            </button>
                          ))}
                        </div>
                        <div className="rotation-name-row">
                          <input
                            type="text"
                            maxLength={ROTATION_LIMIT.name}
                            value={rot.name}
                            placeholder={t('setup.pattern.own', { n: Number(ref.id.slice(3)) })}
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
                      </>
                    )}
                    {mode !== 'own' && (
                      <>
                        <select
                          data-testid="rotation-pick"
                          aria-label={t(`rotEdit.mode.${mode}`)}
                          value={ref.id}
                          onChange={(e) => open({ group: ref.group, id: e.target.value as SituationId })}
                        >
                          {situation
                            ? SITUATION_IDS.map((k) => (
                                <option key={k} value={k}>
                                  {situationName(k)}
                                  {edited({ group: 'situations', id: k })}
                                </option>
                              ))
                            : FORMATION_PATTERNS[formation].map((k) => (
                                <option key={k} value={k}>
                                  {t(`setup.pattern.${k}`)}
                                  {edited({ group: formation, id: k })}
                                </option>
                              ))}
                        </select>
                        <p className="card-help" data-testid="rotation-status">
                          {t(
                            situation && ref.id !== 'twoVOne'
                              ? saved
                                ? 'rotEdit.situation.edited'
                                : 'rotEdit.situation.original'
                              : saved
                                ? 'rotEdit.library.edited'
                                : 'rotEdit.library.original',
                          )}
                        </p>
                      </>
                    )}
                    {situation && (
                      <div className="rotation-inplay">
                        {rot.slots.map((s, k) => (
                          <button
                            key={k}
                            data-testid={`rotation-inplay-${k}`}
                            className={`routine-row m${k}`}
                            aria-pressed={!s.out}
                            disabled={k === ballMan}
                            title={t('rotEdit.inPlay.help')}
                            onClick={() => togglePlayer(k)}
                          >
                            <span className={s.out ? 'routine-dot out' : 'routine-dot'}>{k + 1}</span>
                          </button>
                        ))}
                        <span className="card-help">{t('rotEdit.inPlay.opponents')}</span>
                        {opponents.map((o, k) => (
                          <button
                            key={k}
                            data-testid={`rotation-opponent-inplay-${k}`}
                            className="routine-row opponent"
                            aria-pressed={!!o}
                            title={t('rotEdit.inPlay.help')}
                            onClick={() => toggleOpponent(k)}
                          >
                            <span className={o ? 'routine-dot' : 'routine-dot out'}>{k + 1}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="dialog-card">
                    <div className="routine-row routine-head col-heads" aria-hidden>
                      <span />
                      <span>{t('rotEdit.player')}</span>
                      <span title={t('rotEdit.at.help')}>{t('routine.at')}</span>
                      <span title={t('rotEdit.moves.help')}>{t('routine.moves')}</span>
                    </div>
                    {rot.slots.map(
                      (s, k) =>
                        !s.out && (
                          <div key={k} className={`routine-row m${k}${k === man ? ' shown' : ''}`}>
                            <span className="routine-dot">{k + 1}</span>
                            <button
                              className="link rotation-role"
                              data-testid={`rotation-man-${k}`}
                              title={t('rotEdit.moves.show')}
                              onClick={() => setMan(k)}
                            >
                              {roleName(k)}
                            </button>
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
                            <span className="routine-moves" title={t('rotEdit.moves.help')}>
                              <button
                                data-testid={`rotation-remove-${k}`}
                                aria-label={t('routine.moves.remove')}
                                disabled={s.path.length === 0}
                                onClick={() => removeMove(k, s.path.length - 1)}
                              >
                                −
                              </button>
                              <span data-testid={`rotation-moves-${k}`}>{s.path.length}</span>
                              <button
                                data-testid={`rotation-add-${k}`}
                                aria-label={t('routine.moves.add')}
                                disabled={s.path.length >= ROTATION_MAX_MOVES}
                                onClick={() => addMove(k)}
                              >
                                +
                              </button>
                            </span>
                          </div>
                        ),
                    )}
                    {!shownMan.out && shownMan.path.length > 0 && rot.passes.length > 0 && (
                      <div className="rotation-passes rotation-waits" title={t('rotEdit.after.help')}>
                        <span>{t('rotEdit.after', { n: man + 1 })}</span>
                        {shownMan.path.map((q, i) => (
                          <label key={i} className="rotation-pass-step">
                            <span>{i + 1}.</span>
                            <select
                              data-testid={`rotation-after-${man}-${i}`}
                              value={q.after ?? 0}
                              onChange={(e) =>
                                setMove(man, i, { after: Number(e.target.value) || undefined })
                              }
                            >
                              <option value={0}>{t('rotEdit.after.now')}</option>
                              {rot.passes.map((_, n) => (
                                <option key={n} value={n + 1}>
                                  {t('rotEdit.after.pass', { n: passNo(n + 1) })}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="dialog-card">
                    <h3>{t('rotEdit.passes')}</h3>
                    {situation ? (
                      <div className="rotation-passes">
                        <span>{t('rotEdit.ball')}</span>
                        {manSelect(
                          ballMan,
                          (k) => setPasses(rot.passes, { from: k, to: k }),
                          'rotation-ball',
                        )}
                      </div>
                    ) : (
                      <div className="rotation-passes">
                        <span>1. {t('rotEdit.trigger')}</span>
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
                    )}
                    <div className="rotation-passes">
                      <span>{t('rotEdit.then')}</span>
                      {rot.passes.map((k, i) => (
                        <span key={i} className="rotation-pass-step">
                          <span>{passNo(i + 1)}.</span>
                          {manSelect(k, (n) => setPass(i, n), `rotation-pass-${i}`, holderBefore(i))}
                          <button
                            data-testid={`rotation-pass-earlier-${i}`}
                            aria-label={t('rotEdit.pass.earlier')}
                            title={t('rotEdit.pass.earlier')}
                            disabled={i === 0}
                            onClick={() => movePass(i)}
                          >
                            ‹
                          </button>
                          <button
                            data-testid={`rotation-pass-drop-${i}`}
                            aria-label={t('rotEdit.pass.drop')}
                            title={t('rotEdit.pass.drop')}
                            onClick={() => setPasses(rot.passes.filter((_, n) => n !== i))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      <span className="routine-moves">
                        <button
                          data-testid="rotation-pass-add"
                          aria-label={t('rotEdit.pass.add')}
                          title={t('rotEdit.pass.add')}
                          disabled={rot.passes.length >= ROTATION_LIMIT.passes || inPlay.length < 2}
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
                  data-testid={mode === 'own' ? 'rotation-delete' : 'rotation-reset'}
                  disabled={mode === 'own' && !saved}
                  onClick={() => {
                    if (saved) saveRotation(ref, null)
                    setRot(withOpponents(ref, originalOf(ref)))
                    setMan(0)
                  }}
                >
                  {t(mode === 'own' ? 'routine.delete' : 'rotEdit.reset')}
                </button>
                <button data-testid="rotation-save" onClick={store}>
                  {t('editor.save')}
                </button>
                <button
                  className="primary"
                  data-testid="rotation-try"
                  onClick={() => {
                    store()
                    tryRotation(ref)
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

/** The passes as numbered dashed lines, each from where its man is by then to where the next one is. */
function PassLines(props: { rot: CustomRotation; situation: boolean; passNo: (i: number) => number }) {
  const { rot } = props
  /** Where man `k` is when `played` of the passes have been played. */
  const at = (k: number, played: number): RotationSpot => {
    const s = rot.slots[k]!
    let q: RotationSpot = s.start
    for (const m of s.path) if ((m.after ?? 0) <= played) q = m
    return q
  }
  const lines: { a: RotationSpot; b: RotationSpot; n: number }[] = []
  if (!props.situation)
    lines.push({ a: rot.slots[rot.trigger.from]!.start, b: rot.slots[rot.trigger.to]!.start, n: 1 })
  let holder = rot.trigger.to
  rot.passes.forEach((k, i) => {
    lines.push({ a: at(holder, i), b: at(k, i), n: props.passNo(i + 1) })
    holder = k
  })
  return lines.map((l) => (
    <g key={l.n}>
      <line className="rotation-pass" x1={l.a.x} y1={l.a.d} x2={l.b.x} y2={l.b.d} />
      <text className="rotation-pass-no" x={(l.a.x + l.b.x) / 2} y={(l.a.d + l.b.d) / 2 - 0.2}>
        {l.n}
      </text>
    </g>
  ))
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
  onEdit: (k: PatternKind) => void
  onClose: () => void
}) {
  const t = useT()
  const rotation = useUi((s) => s.quickMatch.rotation)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  const rotations = useUi((s) => s.quickMatch.customRotations[props.formation])
  const tryRotation = useUi((s) => s.tryOwnRotation)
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
  const edited = rotations?.[kind]
  const hasScenario = kind in SCENARIOS
  // The drawing: the runs (every mover but the receiver of its pass) end where the tweak puts them.
  const tpl = edited ?? ROTATION_TEMPLATES[kind]
  const shown = tpl.slots.map((s, k) => {
    if (edited || k === tpl.trigger.to || !s.path.length) return s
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
        disabled={!!edited}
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
              <CourtLines depth={DEPTH} />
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
            <p className="card-help">{t(edited ? 'rotEdit.library.edited' : 'rotEdit.library.help')}</p>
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
                    {rotations?.[k] ? ' ✎' : rotation.tweaks?.[k] ? ' •' : ''}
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
          <button data-testid="tweak-edit" className="primary" onClick={() => props.onEdit(kind)}>
            {t('rotEdit.edit')}
          </button>
          <button
            data-testid="tweak-try"
            disabled={!hasScenario && !edited}
            title={hasScenario || edited ? undefined : t('rotEdit.tweak.noLab')}
            onClick={() => {
              if (edited) tryRotation({ group: props.formation, id: kind })
              else setLab({ scenario: kind as ScenarioId })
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
function CourtLines({ depth }: { depth: number }) {
  const r = 6
  return (
    <g className="court-lines">
      <rect x={-10} y={0} width={20} height={depth} />
      <line x1={-10} y1={20} x2={10} y2={20} />
      <circle cx={0} cy={20} r={3} />
      <path d={`M${-1.5 - r},0 A${r},${r} 0 0 0 -1.5,${r} L1.5,${r} A${r},${r} 0 0 0 ${1.5 + r},0`} />
      <circle cx={0} cy={6} r={0.12} />
      <circle cx={0} cy={10} r={0.12} />
      <rect className="court-goal" x={-1.5} y={-1} width={3} height={1} />
    </g>
  )
}
