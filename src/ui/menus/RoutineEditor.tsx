import { useRef, useState, type PointerEvent } from 'react'
import type { TranslationKey } from '../../localization/i18n'
import {
  CUSTOM_ROUTINE_IDS,
  ROUTINE_LIMIT,
  ROUTINE_MAX_MOVES,
  ROUTINE_ROLES,
  ROUTINE_TAKER,
  SET_PIECE_KINDS,
  SET_PIECE_ROUTINES,
  type CustomRoutine,
  type CustomRoutineId,
  type DrawnRoutineId,
  type RoutineRole,
  type RoutineSpot,
  type SetPieceKind,
} from '../../simulation/Tactics'
import { ROUTINE_BALL, routineDrawing, routineOpponents } from '../../lab/drawings'
import { useUi } from '../store'
import { useT } from '../useT'
import { DialogTabs } from './DialogTabs'

const KIND_TABS = SET_PIECE_KINDS.map((k) => ({ id: k, label: `setup.setPiece.${k}` as TranslationKey }))

/** A first draft: a short man, a runner to the near post, a deep man (from the ball). */
function draft(): CustomRoutine {
  return {
    name: '',
    slots: [
      { role: 'short', start: { a: 5.5, b: 4.5 }, path: [{ a: 2.6, b: 1.8 }], at: 0.5 },
      { role: 'runner', start: { a: 9, b: 7 }, path: [{ a: 8, b: 2 }], at: 0.8 },
      { role: 'deep', start: { a: 11, b: 11 }, path: [{ a: 9, b: 8 }], at: 1.3 },
    ],
    takerPath: [],
  }
}

const isOwn = (id: DrawnRoutineId): id is CustomRoutineId => id.startsWith('own')
/** What a routine starts from: the library's, or a first draft of an own one. */
const originalOf = (kind: SetPieceKind, id: DrawnRoutineId): CustomRoutine =>
  isOwn(id) ? draft() : routineDrawing(kind, id)

/** The start spot (`move` -1) or one of the moves of a man or of the taker; `opponent`: a defender. */
type Handle = { slot: number | 'taker'; move: number; opponent?: boolean }

/** A new move: a few metres on from the last spot, towards the goal and the middle (kept on court). */
function nextMove(from: RoutineSpot): RoutineSpot {
  return {
    a: Math.max(-ROUTINE_LIMIT.a, Math.min(ROUTINE_LIMIT.a, from.a + 2)),
    b: Math.max(ROUTINE_LIMIT.bMin, Math.min(ROUTINE_LIMIT.bMax, from.b > 2 ? from.b - 2.5 : from.b + 2.5)),
  }
}

/**
 * Own set pieces (Tactical Lab, 7.10e3): the attacking half with the ball where the set piece is taken;
 * drag each of the three men from his start spot along up to three moves, give him a job and the moment
 * he goes, and (optionally) up to three moves of the taker once he has played it, and who the ball goes
 * to. Saved as Own 1-3 of the set piece, picked for matches in the tactics menu, or as the player's
 * version of a library routine, played in its place until reset. Tried here in the Lab.
 */
export function RoutineEditor() {
  const t = useT()
  const routines = useUi((s) => s.quickMatch.customRoutines)
  const saveRoutine = useUi((s) => s.saveCustomRoutine)
  const tryRoutine = useUi((s) => s.tryOwnRoutine)
  const close = useUi((s) => s.setRoutineEditor)
  const startItem = useUi((s) => s.routineEditorItem)
  const load = (k: SetPieceKind, i: DrawnRoutineId) => {
    const r = routines[k]?.[i] ?? originalOf(k, i)
    return { ...r, opponents: r.opponents ?? routineOpponents(k) }
  }
  const [kind, setKind] = useState<SetPieceKind>(startItem?.kind ?? 'corner')
  const [id, setId] = useState<DrawnRoutineId>(startItem?.id ?? 'own1')
  const [routine, setRoutine] = useState<CustomRoutine>(() => load(kind, id))
  const [handle, setHandle] = useState<Handle | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const ball = ROUTINE_BALL[kind]
  const saved = routines[kind]?.[id]

  const passes = routine.passes ?? []
  const opponents = routine.opponents ?? []

  const open = (k: SetPieceKind, i: DrawnRoutineId) => {
    setKind(k)
    setId(i)
    setRoutine(load(k, i))
  }
  /** The passes in turn; one that goes to the man who already has the ball is left out. */
  const setPasses = (list: number[]) => {
    const next: number[] = []
    for (const n of list) if (n !== (next[next.length - 1] ?? ROUTINE_TAKER)) next.push(n)
    setRoutine({ ...routine, passes: next })
  }
  const toSvg = (s: RoutineSpot) => ({ x: ball.x - s.a, y: ball.d + s.b })
  const fromPointer = (e: PointerEvent): RoutineSpot | null => {
    const m = svgRef.current?.getScreenCTM()?.inverse()
    if (!m) return null
    const x = Math.max(-9.5, Math.min(9.5, m.a * e.clientX + m.c * e.clientY + m.e))
    const y = Math.max(0.3, Math.min(19.5, m.b * e.clientX + m.d * e.clientY + m.f))
    const clampB = (b: number) => Math.max(ROUTINE_LIMIT.bMin, Math.min(ROUTINE_LIMIT.bMax, b))
    return { a: Math.round((ball.x - x) * 10) / 10, b: Math.round(clampB(y - ball.d) * 10) / 10 }
  }
  const move = (e: PointerEvent) => {
    if (!handle) return
    const at = fromPointer(e)
    if (!at) return
    const h = handle
    const put = (path: RoutineSpot[]) => path.map((m, k) => (k === h.move ? at : m))
    if (h.opponent) setRoutine({ ...routine, opponents: opponents.map((o, k) => (k === h.slot ? at : o)) })
    else if (h.slot === 'taker') setRoutine({ ...routine, takerPath: put(routine.takerPath) })
    else
      setRoutine({
        ...routine,
        slots: routine.slots.map((s, i) =>
          i !== h.slot ? s : h.move < 0 ? { ...s, start: at } : { ...s, path: put(s.path) },
        ),
      })
  }
  const addMove = (slot: number | 'taker') => {
    if (slot === 'taker') {
      const p = routine.takerPath
      setRoutine({ ...routine, takerPath: [...p, nextMove(p[p.length - 1] ?? { a: 4, b: 2 })] })
    } else {
      const s = routine.slots[slot]!
      setSlot(slot, { path: [...s.path, nextMove(s.path[s.path.length - 1] ?? s.start)] })
    }
  }
  const removeMove = (slot: number | 'taker') => {
    if (slot === 'taker') setRoutine({ ...routine, takerPath: routine.takerPath.slice(0, -1) })
    else setSlot(slot, { path: routine.slots[slot]!.path.slice(0, -1) })
  }
  /** The moves stepper of a man or the taker (none: he stays). */
  const stepper = (slot: number | 'taker', count: number, min: number) => (
    <span className="routine-moves" title={t('routine.moves.help')}>
      <button
        data-testid={`routine-remove-${slot}`}
        aria-label={t('routine.moves.remove')}
        disabled={count <= min}
        onClick={() => removeMove(slot)}
      >
        −
      </button>
      <span data-testid={`routine-moves-${slot}`}>{count}</span>
      <button
        data-testid={`routine-add-${slot}`}
        aria-label={t('routine.moves.add')}
        disabled={count >= ROUTINE_MAX_MOVES}
        onClick={() => addMove(slot)}
      >
        +
      </button>
    </span>
  )
  /** A path from a spot through its moves, with a draggable numbered ring at each move. */
  const pathOf = (slot: number | 'taker', from: RoutineSpot, path: RoutineSpot[]) => {
    const pts = [from, ...path].map(toSvg)
    return (
      <>
        <polyline className="routine-path" points={pts.map((q) => `${q.x},${q.y}`).join(' ')} />
        {path.map((m, k) => {
          const q = toSvg(m)
          return (
            <g key={k} data-testid={`routine-to-${slot}-${k}`} onPointerDown={grab({ slot, move: k })}>
              <circle className="routine-to" cx={q.x} cy={q.y} r={0.7} />
              <text className="routine-move-no" x={q.x} y={q.y + 0.22}>
                {k + 1}
              </text>
            </g>
          )
        })}
      </>
    )
  }
  const grab = (h: Handle) => (e: PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId)
    setHandle(h)
  }
  const setSlot = (i: number, patch: Partial<CustomRoutine['slots'][number]>) =>
    setRoutine({ ...routine, slots: routine.slots.map((s, k) => (k === i ? { ...s, ...patch } : s)) })
  const name = (i: CustomRoutineId) =>
    routines[kind]?.[i]?.name || t('setup.routine.own', { n: Number(i.slice(3)) })
  const r = 6 // penalty area radius
  const b0 = toSvg({ a: 0, b: 0 })

  return (
    <div className="pause-overlay" data-testid="routine-editor" data-menu>
      <div className="dialog routine-editor">
        <header className="dialog-header">
          <h2>{t('routine.title')}</h2>
        </header>
        <DialogTabs
          tabs={KIND_TABS}
          value={kind}
          onChange={(k) => open(k, isOwn(id) ? id : SET_PIECE_ROUTINES[k][0])}
          testId="routine-kind"
        />
        <div className="dialog-body">
          <div className="dialog-cols routine-cols">
            <div className="dialog-section editor-left">
              <svg
                ref={svgRef}
                className="routine-court"
                viewBox="-10.6 -1.6 21.2 21.8"
                data-testid="routine-court"
                onPointerMove={move}
                onPointerUp={() => setHandle(null)}
                onPointerCancel={() => setHandle(null)}
              >
                <g className="court-lines">
                  <rect x={-10} y={0} width={20} height={20} />
                  <path
                    d={`M${-1.5 - r},0 A${r},${r} 0 0 0 -1.5,${r} L1.5,${r} A${r},${r} 0 0 0 ${1.5 + r},0`}
                  />
                  <circle cx={0} cy={6} r={0.12} />
                  <circle cx={0} cy={10} r={0.12} />
                  <path d="M-3,20 A3,3 0 0 1 3,20" />
                  <rect className="court-goal" x={-1.5} y={-1} width={3} height={1} />
                </g>
                {opponents.map((o, k) => {
                  const q = toSvg(o)
                  return (
                    <g
                      key={`o${k}`}
                      className="routine-man opponent"
                      data-testid={`routine-opponent-${k}`}
                      onPointerDown={grab({ slot: k, move: -1, opponent: true })}
                    >
                      <circle className="routine-start" cx={q.x} cy={q.y} r={0.8} />
                      <text x={q.x} y={q.y + 0.3}>
                        {k + 1}
                      </text>
                    </g>
                  )
                })}
                {passes.map((k, i) => {
                  // (Each pass to where its man's moves end; the taker's first from the ball.)
                  const spot = (n: number) => {
                    const path = n === ROUTINE_TAKER ? routine.takerPath : routine.slots[n]!.path
                    return toSvg(path.at(-1) ?? routine.slots[n]?.start ?? { a: 0, b: 0 })
                  }
                  const from = i ? spot(passes[i - 1]!) : b0
                  const to = spot(k)
                  return (
                    <g key={`p${i}`}>
                      <line className="rotation-pass" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                      <text
                        className="rotation-pass-no"
                        x={(from.x + to.x) / 2}
                        y={(from.y + to.y) / 2 - 0.2}
                      >
                        {i + 1}
                      </text>
                    </g>
                  )
                })}
                {routine.slots.map((s, i) => {
                  const a = toSvg(s.start)
                  return (
                    <g key={i} className={`routine-man m${i}`}>
                      {pathOf(i, s.start, s.path)}
                      <g data-testid={`routine-start-${i}`} onPointerDown={grab({ slot: i, move: -1 })}>
                        <circle className="routine-start" cx={a.x} cy={a.y} r={0.9} />
                        <text x={a.x} y={a.y + 0.3}>
                          {i + 1}
                        </text>
                      </g>
                    </g>
                  )
                })}
                <g className="routine-man taker">
                  {pathOf('taker', { a: 0, b: 0 }, routine.takerPath)}
                  <circle className="routine-start" cx={b0.x} cy={b0.y} r={0.9} />
                  <text x={b0.x} y={b0.y + 0.3}>
                    P
                  </text>
                </g>
                <circle className="routine-ball" cx={b0.x} cy={b0.y} r={0.35} />
              </svg>
              <ol className="editor-how card-help">
                <li>{t('routine.how1')}</li>
                <li>{t('routine.how2')}</li>
                <li>{t('routine.how3')}</li>
              </ol>
            </div>

            <section className="dialog-section">
              <div className="dialog-card">
                <div className="segmented" role="group" aria-label={t('routine.slot')}>
                  {CUSTOM_ROUTINE_IDS.map((i) => (
                    <button
                      key={i}
                      data-testid={`routine-slot-${i}`}
                      className={i === id ? 'active' : ''}
                      onClick={() => open(kind, i)}
                    >
                      {name(i)}
                    </button>
                  ))}
                </div>
                <div className="segmented" role="group" aria-label={t('routine.library')}>
                  {SET_PIECE_ROUTINES[kind].map((i) => (
                    <button
                      key={i}
                      data-testid={`routine-slot-${i}`}
                      className={i === id ? 'active' : ''}
                      onClick={() => open(kind, i)}
                    >
                      {t(`setup.routine.${i}`)}
                      {routines[kind]?.[i] ? ' ✎' : ''}
                    </button>
                  ))}
                </div>
                {!isOwn(id) && (
                  <p className="card-help" data-testid="routine-status">
                    {t(saved ? 'routine.edited' : 'routine.original')}
                  </p>
                )}
                {isOwn(id) && (
                  <input
                    type="text"
                    maxLength={ROUTINE_LIMIT.name}
                    value={routine.name}
                    placeholder={t('setup.routine.own', { n: Number(id.slice(3)) })}
                    aria-label={t('routine.name')}
                    data-testid="routine-name"
                    onChange={(e) => setRoutine({ ...routine, name: e.target.value })}
                  />
                )}
              </div>
              <div className="dialog-card">
                <div className="routine-row routine-head col-heads" aria-hidden>
                  <span />
                  <span>{t('routine.role')}</span>
                  <span title={t('routine.at.help')}>{t('routine.at')}</span>
                  <span title={t('routine.moves.help')}>{t('routine.moves')}</span>
                </div>
                {routine.slots.map((s, i) => (
                  <div key={i} className={`routine-row m${i}`}>
                    <span className="routine-dot">{i + 1}</span>
                    <select
                      data-testid={`routine-role-${i}`}
                      value={s.role}
                      aria-label={t('routine.role')}
                      onChange={(e) => setSlot(i, { role: e.target.value as RoutineRole })}
                    >
                      {ROUTINE_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {t(`routine.role.${role}`)}
                        </option>
                      ))}
                    </select>
                    <label className="routine-at" title={t('routine.at.help')}>
                      <input
                        type="range"
                        min={0}
                        max={ROUTINE_LIMIT.at}
                        step={0.1}
                        data-testid={`routine-at-${i}`}
                        value={s.at}
                        onChange={(e) => setSlot(i, { at: Number(e.target.value) })}
                      />
                      <span>{s.at.toFixed(1)} s</span>
                    </label>
                    {stepper(i, s.path.length, 0)}
                  </div>
                ))}
                <div className="routine-row taker">
                  <span className="routine-dot">P</span>
                  <span className="routine-taker-label">{t('routine.takerRun')}</span>
                  {stepper('taker', routine.takerPath.length, 0)}
                </div>
              </div>
              <div className="dialog-card">
                <h3>{t('routine.passes')}</h3>
                <div className="rotation-passes">
                  <span>{t('routine.passes.first')}</span>
                  <select
                    data-testid="routine-pass-0"
                    value={passes[0] ?? -1}
                    onChange={(e) => {
                      const k = Number(e.target.value)
                      setPasses(k < 0 ? [] : [k, ...passes.slice(1)])
                    }}
                  >
                    <option value={-1}>{t('routine.passes.open')}</option>
                    {routine.slots.map((_, k) => (
                      <option key={k} value={k}>
                        {k + 1}
                      </option>
                    ))}
                  </select>
                  {passes.slice(1).map((n, i) => (
                    <span key={i} className="rotation-pass-step">
                      <span>→</span>
                      <select
                        data-testid={`routine-pass-${i + 1}`}
                        value={n}
                        onChange={(e) =>
                          setPasses(passes.map((q, m) => (m === i + 1 ? Number(e.target.value) : q)))
                        }
                      >
                        {[0, 1, 2, ROUTINE_TAKER].map((k) => (
                          <option key={k} value={k} disabled={k === passes[i]}>
                            {k === ROUTINE_TAKER ? `P ${t('routine.taker')}` : k + 1}
                          </option>
                        ))}
                      </select>
                      <button
                        data-testid={`routine-pass-drop-${i + 1}`}
                        aria-label={t('rotEdit.pass.drop')}
                        title={t('rotEdit.pass.drop')}
                        onClick={() => setPasses(passes.filter((_, m) => m !== i + 1))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <span className="routine-moves">
                    <button
                      data-testid="routine-pass-add"
                      aria-label={t('rotEdit.pass.add')}
                      title={t('rotEdit.pass.add')}
                      disabled={passes.length === 0 || passes.length >= ROUTINE_LIMIT.passes}
                      onClick={() => setPasses([...passes, passes[passes.length - 1] === 0 ? 1 : 0])}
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
          <button data-testid="routine-close" onClick={() => close(false)}>
            {t('routine.close')}
          </button>
          <div className="routine-actions">
            <button
              className="danger"
              data-testid={isOwn(id) ? 'routine-delete' : 'routine-reset'}
              disabled={isOwn(id) && !saved}
              onClick={() => {
                if (saved) saveRoutine(kind, id, null)
                setRoutine({ ...originalOf(kind, id), opponents: routineOpponents(kind) })
              }}
            >
              {t(isOwn(id) ? 'routine.delete' : 'rotEdit.reset')}
            </button>
            <button data-testid="routine-save" onClick={() => saveRoutine(kind, id, routine)}>
              {t('editor.save')}
            </button>
            <button
              className="primary"
              data-testid="routine-try"
              onClick={() => {
                saveRoutine(kind, id, routine)
                tryRoutine(kind, id)
              }}
            >
              {t('routine.try')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
