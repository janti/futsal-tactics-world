import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { TeamId } from '../../src/simulation/MatchState'

/** Open play, everybody far off; the ball loose at (0, 0) rolling at `vel`. */
function open(humanTeam: TeamId | null, vel = { x: 0, y: 0 }) {
  const sim = new MatchSimulation({ seed: 1, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = { x: p.team === 0 ? -12 : 12, y: (p.id % 5) * 3 - 6 }
  }
  Object.assign(s.ball, {
    ownerId: null,
    mode: 'free',
    inHands: false,
    pos: { x: 0, y: 0 },
    vel,
    z: 0,
    vz: 0,
  })
  Object.assign(s.ball, { intendedReceiverId: null, duel: null, contest: null, lastKickerId: null })
  return { sim, s }
}

describe('fighting for the ball', () => {
  it('a computer player level with a rolling loose ball goes onto it and wins it', () => {
    const { sim, s } = open(null, { x: 2, y: 0 })
    const p = sim.player(7)
    p.pos = { x: 0.2, y: 0.7 }
    p.vel = { x: 2, y: 0 }
    s.ball.lastTouchTeam = 0
    let t = 0
    while (t < 90 && s.ball.ownerId !== 7) {
      sim.step()
      t++
    }
    expect(s.ball.ownerId).toBe(7)
    expect(t).toBeLessThan(45)
  })

  for (const mode of ['assisted', 'nearest'] as const)
    it(`${mode} selection: the man of ours racing an opponent for a loose ball is the one controlled`, () => {
      const { sim, s } = open(0)
      s.control.defensiveSwitch = mode
      ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
      s.autoSwitchHold = 0
      // Our own touch last (so it is not "defending"): it still goes to the man in the contest.
      s.ball.lastTouchTeam = 0
      sim.player(3).pos = { x: -0.9, y: 0 }
      sim.player(8).pos = { x: 0.9, y: 0 }
      sim.step()
      expect(s.controlledId).toBe(3)
    })

  it('assisted selection: our man right on their carrier is controlled, not one standing off', () => {
    const { sim, s } = open(0)
    s.control.defensiveSwitch = 'assisted'
    ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
    s.autoSwitchHold = 0
    const carrier = sim.player(8)
    carrier.pos = { x: 0, y: -0.4 }
    Object.assign(s.ball, { ownerId: 8, mode: 'controlled', lastTouchTeam: 1 })
    s.possessionTeam = 1
    sim.player(3).pos = { x: 0, y: -1.3 }
    sim.step()
    expect(s.controlledId).toBe(3)
  })

  it('manual selection never moves control into the contest', () => {
    const { sim, s } = open(0)
    s.control.defensiveSwitch = 'manual'
    ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
    // (Their touch last: defending, where manual leaves the choice to the button.)
    s.ball.lastTouchTeam = 1
    // (The race already decided, so no foul in it hands the ball, and control, to a free-kick taker.)
    s.ball.contest = { loserId: 8, until: s.time + 1 }
    sim.player(3).pos = { x: -0.9, y: 0 }
    sim.player(8).pos = { x: 0.9, y: 0 }
    sim.step()
    expect(s.controlledId).toBe(1)
  })
})
