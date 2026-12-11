import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { SCENARIOS, applyScenario } from '../../src/lab/scenarios'
import { COURT } from '../../src/simulation/SimulationConfig'
import { sanitizeCustomRotations, type CustomRotation } from '../../src/simulation/Tactics'
import type { MatchEvent } from '../../src/simulation/Events'

/**
 * An own 3-1 rotation: the fixo plays it to the right wing and goes round him up the line (two moves);
 * the wing carries it inside, the left wing fills the middle behind, and the wing plays the fixo in.
 * Slots: FIXO, ALA_L, ALA_R, PIVOT (the Lab's 3-1 build-up spots).
 */
const OWN: CustomRotation = {
  name: 'Fixo round',
  slots: [
    {
      start: { x: 0, d: 27 },
      path: [
        { x: 4, d: 23 },
        { x: 7, d: 16 },
      ],
      at: 0,
    },
    { start: { x: -7, d: 25 }, path: [{ x: -1, d: 27 }], at: 0.3 },
    { start: { x: 7, d: 25 }, path: [{ x: 3, d: 24 }], at: 0.2 },
    { start: { x: 0, d: 12 }, path: [], at: 0 },
  ],
  trigger: { from: 0, to: 2 },
  passes: [0],
}

describe('own rotations (Tactical Lab)', () => {
  it('are kept when valid; a broken trigger or pass chain is dropped or cut', () => {
    const ok = sanitizeCustomRotations({
      '3-1': { own1: OWN, own2: { ...OWN, trigger: { from: 1, to: 1 } } },
    })
    expect(ok['3-1']?.own1?.slots[0]!.path).toHaveLength(2)
    expect(ok['3-1']?.own2).toBeUndefined()
    const cut = sanitizeCustomRotations({ '3-1': { own1: { ...OWN, passes: [0, 0, 1] } } })
    expect(cut['3-1']?.own1?.passes).toEqual([0])
  })

  it('the drawn pass starts it: the men make their moves and the ball goes on to the fixo', () => {
    let started = 0
    let movesRun = 0
    let passed = 0
    const seeds = [1, 2, 3, 4, 5, 6]
    for (const seed of seeds) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        rules: { halfLength: 99 * 60 },
        tactics: [{ formation: '3-1', customRotations: { '3-1': { own1: OWN } } }, {}],
      })
      sim.state.drill = true
      sim.step()
      applyScenario(sim.state, SCENARIOS.baseEight, 0)
      const s = sim.state
      const fixo = s.players.find((p) => p.team === 0 && p.role === 'FIXO')!
      const wing = s.players.find((p) => p.team === 0 && p.role === 'ALA_R')!
      s.labOpening = { from: fixo.id, to: wing.id }
      sim.drainEvents()
      const dir = s.teams[0].attackDir
      const goalY = dir * COURT.halfLength
      const spot = (x: number, d: number) => ({ x: x * dir, y: goalY - dir * d })
      const last = spot(7, 16)
      let custom = false
      let reached = false
      let toFixo = false
      for (let i = 0; i < 60 * 8; i++) {
        sim.step()
        if (s.rotation[0]?.kind === 'custom') custom = true
        if (Math.hypot(fixo.pos.x - last.x, fixo.pos.y - last.y) < 2) reached = true
        const ev = sim.drainEvents() as MatchEvent[]
        if (custom && s.ball.ownerId === fixo.id && reached) toFixo = true
        if (toFixo || ev.some((e) => e.type === 'GoalScored')) break
      }
      if (custom) started++
      if (reached) movesRun++
      if (toFixo) passed++
    }
    expect(started).toBe(seeds.length)
    expect(movesRun).toBeGreaterThanOrEqual(seeds.length - 1)
    expect(passed).toBeGreaterThanOrEqual(seeds.length - 2)
  })
})
