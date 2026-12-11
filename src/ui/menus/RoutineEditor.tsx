import { useRef, useState, type PointerEvent } from 'react'
import type { TranslationKey } from '../../localization/i18n'
import {
  CUSTOM_ROUTINE_IDS,
  ROUTINE_LIMIT,
  ROUTINE_MAX_MOVES,
  ROUTINE_ROLES,
  SET_PIECE_KINDS,
  type CustomRoutine,
  type CustomRoutineId,
  type RoutineRole,
  type RoutineSpot,
  type SetPieceKind,
} from '../../simulation/Tactics'
import { useUi } from '../store'
import { useT } from '../useT'
import { DialogTabs } from './DialogTabs'

/** Where the ball is in the editor (and in the Lab scenario the routine is tried in): x across, d from goal. */
const BALL: Record<SetPieceKind, { x: number; d: number }> = {
  corner: { x: 9.85, d: 0.15 },
  kickIn: { x: 10, d: 9 },
  freeKick: { x: 4, d: 12 },
}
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

/** The start spot (`move` -1) or one of the moves of a man or of the taker. */
type Handle = { slot: number | 'taker'; move: number }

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
 * he goes, and (optionally) up to three moves of the taker once he has played it. Saved as Own 1-3 of the set piece, picked for
 * matches in the tactics menu and tried here in the Lab.
 */
export function RoutineEditor() {
  const t = useT()
  const routines = useUi((s) => s.quickMatch.customRoutines)
  const saveRoutine = useUi((s) => s.saveCustomRoutine)
  const tryRoutine = useUi((s) => s.tryOwnRoutine)
  const close = useUi((s) => s.setRoutineEditor)
  const [kind, setKind] = useState<SetPieceKind>('corner')
  const [id, setId] = useState<CustomRoutineId>('own1')
  const [routine, setRoutine] = useState<CustomRoutine>(() => routines.corner?.own1 ?? draft())
  const [handle, setHandle] = useState<Handle | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const ball = BALL[kind]
  const saved = routines[kind]?.[id]

  const open = (k: SetPieceKind, i: CustomRoutineId) => {
    setKind(k)
    setId(i)
    setRoutine(routines[k]?.[i] ?? draft())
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
    if (h.slot === 'taker') setRoutine({ ...routine, takerPath: put(routine.takerPath) })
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
      setSlot(slot, { path: [...s.path, nextMove(s.path[s.path.length - 1]!)] })
    }
  }
  const removeMove = (slot: number | 'taker') => {
    if (slot === 'taker') setRoutine({ ...routine, takerPath: routine.takerPath.slice(0, -1) })
    else setSlot(slot, { path: routine.slots[slot]!.path.slice(0, -1) })
  }
  /** The moves stepper of a man (at least one move) or the taker (none: he stays). */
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
        <DialogTabs tabs={KIND_TABS} value={kind} onChange={(k) => open(k, id)} testId="routine-kind" />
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
                <input
                  type="text"
                  maxLength={ROUTINE_LIMIT.name}
                  value={routine.name}
                  placeholder={t('setup.routine.own', { n: Number(id.slice(3)) })}
                  aria-label={t('routine.name')}
                  data-testid="routine-name"
                  onChange={(e) => setRoutine({ ...routine, name: e.target.value })}
                />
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
                    {stepper(i, s.path.length, 1)}
                  </div>
                ))}
                <div className="routine-row taker">
                  <span className="routine-dot">P</span>
                  <span className="routine-taker-label">{t('routine.takerRun')}</span>
                  {stepper('taker', routine.takerPath.length, 0)}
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
              data-testid="routine-delete"
              disabled={!saved}
              onClick={() => {
                saveRoutine(kind, id, null)
                setRoutine(draft())
              }}
            >
              {t('routine.delete')}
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
