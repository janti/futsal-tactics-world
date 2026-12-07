import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'
import type { PlayerState } from '../../src/simulation/MatchState'
import { KEEPER_HIGH } from '../../src/ai/player/goalkeeper'

type Internals = { giveBall(p: PlayerState): void }

function inPlay() {
  const sim = new MatchSimulation({
    seed: 4,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
  })
  for (let i = 0; i < 60 * 6 && sim.state.phase !== 'play'; i++) sim.step()
  return sim
}

/** Team `team` keeps the ball at `y` (in its attacking direction) for `seconds`. */
function hold(sim: MatchSimulation, team: 0 | 1, depth: number, seconds: number) {
  const s = sim.state
  const dir = s.teams[team].attackDir
  const carrier = s.players.find((p) => p.team === team && p.role !== 'GK')!
  for (let i = 0; i < seconds * 60; i++) {
    // (Open play throughout: no fouls or restarts from the teleported carrier.)
    s.phase = 'play'
    s.restart = null
    for (const o of s.players) if (o.team !== team && o.role !== 'GK') o.pos = { x: -8, y: o.pos.y }
    carrier.pos = { x: 2, y: dir * depth }
    carrier.vel = { x: 0, y: 0 }
    s.ball.pos = { x: 2, y: dir * (depth + 0.3) }
    s.ball.vel = { x: 0, y: 0 }
    s.ball.z = 0
    s.ball.vz = 0
    ;(sim as unknown as Internals).giveBall(carrier)
    carrier.aiHoldTimer = 0
    sim.step()
  }
}

const keeperOut = (sim: MatchSimulation, team: 0 | 1) => {
  const s = sim.state
  const gk = s.players.find((p) => p.team === team && p.role === 'GK')!
  return gk.pos.y * s.teams[team].attackDir + COURT.halfLength
}

describe('keeper up the court in attack', () => {
  it('stands 6-10 m out while his team has the ball deep in the opponents’ half, further the deeper it is', () => {
    const sim = inPlay()
    hold(sim, 0, 3, 4)
    const near = keeperOut(sim, 0)
    expect(near).toBeGreaterThan(KEEPER_HIGH.near - 0.6)
    hold(sim, 0, COURT.halfLength - 3, 3)
    const far = keeperOut(sim, 0)
    expect(far).toBeGreaterThan(near + 1.5)
    expect(far).toBeLessThan(KEEPER_HIGH.far + 0.6)
  })

  it('goes back to his goal when the ball is lost', () => {
    const sim = inPlay()
    hold(sim, 0, COURT.halfLength - 3, 4)
    expect(keeperOut(sim, 0)).toBeGreaterThan(8)
    // The opponents win it in their own half.
    hold(sim, 1, -6, 3)
    expect(keeperOut(sim, 0)).toBeLessThan(2.6)
  })
})
