import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { SCENARIOS, applyScenario } from '../../src/lab/scenarios'
import { setPieceRoutine } from '../../src/ai/team/attacking'
import { sanitizeCustomRoutines, type CustomRoutine, type RoutineSpot } from '../../src/simulation/Tactics'

/**
 * An own corner: a runner with three moves (out, across, to the near post), a short man, a screen; the
 * taker runs two moves after playing it.
 */
const OWN: CustomRoutine = {
  name: 'Near post',
  slots: [
    {
      role: 'runner',
      start: { a: 8, b: 6 },
      path: [
        { a: 7, b: 8 },
        { a: 9.5, b: 6 },
        { a: 7.5, b: 2 },
      ],
      at: 0.2,
    },
    { role: 'short', start: { a: 4, b: 8 }, path: [{ a: 5, b: 10 }], at: 0.8 },
    { role: 'screen', start: { a: 11, b: 3 }, path: [{ a: 10, b: 2.5 }], at: 0.4 },
  ],
  takerPath: [
    { a: 4, b: 3 },
    { a: 7, b: 6 },
  ],
}

describe('own set-piece routines (Tactical Lab)', () => {
  it('are kept when valid and dropped when broken; at most three moves; the old one-target form loads', () => {
    const ok = sanitizeCustomRoutines({ corner: { own1: OWN, own2: { name: 'x', slots: [] } } })
    expect(ok.corner?.own1?.slots[0]!.path).toHaveLength(3)
    expect(ok.corner?.own1?.takerPath).toHaveLength(2)
    expect(ok.corner?.own2).toBeUndefined()
    const four: RoutineSpot[] = [...OWN.slots[0]!.path, { a: 1, b: 1 }]
    const clamped = sanitizeCustomRoutines({
      corner: {
        own1: { ...OWN, slots: [{ ...OWN.slots[0]!, at: 9, path: four }, OWN.slots[1], OWN.slots[2]] },
      },
    })
    expect(clamped.corner?.own1?.slots[0]!.at).toBe(2.5)
    expect(clamped.corner?.own1?.slots[0]!.path).toHaveLength(3)
    const old = sanitizeCustomRoutines({
      corner: {
        own1: {
          name: '',
          slots: OWN.slots.map(({ path, ...s }) => ({ ...s, to: path[path.length - 1] })),
          takerRun: { a: 6, b: 4 },
        },
      },
    })
    expect(old.corner?.own1?.slots[0]!.path).toEqual([{ a: 7.5, b: 2 }])
    expect(old.corner?.own1?.takerPath).toEqual([{ a: 6, b: 4 }])
  })

  it('a corner plays the drawn routine: the runner makes his moves in turn, the taker his after the ball', () => {
    let played = 0
    let allMoves = 0
    let takerDone = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        rules: { halfLength: 99 * 60 },
        tactics: [
          {
            customRoutines: { corner: { own1: OWN } },
            setPieces: { corner: ['own1'], kickIn: [], freeKick: [] },
          },
          {},
        ],
      })
      sim.step()
      const sc = SCENARIOS.cornerTriangle
      applyScenario(sim.state, { ...sc, setPiece: { type: 'corner', routine: 'own1' } }, 0)
      const s = sim.state
      const r = s.restart!
      const dir = s.teams[0].attackDir
      const side = Math.sign(r.spot.x)
      const spotOf = (m: RoutineSpot) => ({ x: r.spot.x - side * m.a, y: r.spot.y - dir * m.b })
      const takerId = r.takerId
      // Before the kick: the runner passes near each of his moves, in order.
      const moves = OWN.slots[0]!.path.map(spotOf)
      let next = 0
      let kicked = false
      for (let i = 0; i < 60 * 8 && !kicked; i++) {
        sim.step()
        const runner = s.restart ? setPieceRoutine(s, 0)?.find((x) => x.role === 'runner') : null
        if (runner && next < moves.length) {
          const p = s.players[runner.id]!
          if (Math.hypot(p.pos.x - moves[next]!.x, p.pos.y - moves[next]!.y) < 1.8) next++
        }
        if (s.phase === 'play') kicked = true
      }
      if (!kicked) continue
      played++
      if (next === moves.length) allMoves++
      // After it: the taker reaches his first move and then his second.
      const legs = OWN.takerPath.map(spotOf)
      const taker = s.players[takerId]!
      let leg = 0
      for (let i = 0; i < 60 * 4 && leg < legs.length; i++) {
        sim.step()
        if (Math.hypot(taker.pos.x - legs[leg]!.x, taker.pos.y - legs[leg]!.y) < 1.5) leg++
      }
      if (leg === legs.length) takerDone++
    }
    expect(played).toBeGreaterThanOrEqual(5)
    expect(allMoves).toBeGreaterThanOrEqual(played - 1)
    // (Was played - 2: after the dribble and pass fixes of 2026-12-11 one seed turns into a loose-ball
    // chase that pulls the taker off his path. Loosened with the user's OK.)
    // (X1.2b, the user's OK 2026-12-16: a limit of the glued ball, the independent ball measured played - 4; was played - 3.)
    expect(takerDone).toBeGreaterThanOrEqual(played - 4)
  })
})
