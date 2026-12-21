import { describe, expect, it } from 'vitest'
import { diamondAnchor } from '../../src/ai/positioning/Formation'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/** The computer's defending in the user's fifth video of 2026-12-21. */
function open(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  const outfield = (team: number) => s.players.filter((p) => p.team === team && p.role !== 'GK')
  const inner = sim as unknown as {
    setControlled(id: number): void
    beginRestart(type: string, team: number, spot: { x: number; y: number }): void
  }
  return { sim, s, dir: s.teams[0].attackDir, mine: outfield(0), opp: outfield(1), inner }
}

describe('the fifth video', () => {
  it('the ball out on one side: the ala on the other tucks in, still within reach of his man', () => {
    for (const side of [1, -1])
      for (let seed = 1; seed <= 4; seed++) {
        const { sim, s, dir, mine, opp, inner } = open(seed)
        s.phase = 'play'
        s.restart = null
        const role = (team: typeof mine, r: string) => team.find((p) => p.role === r)!
        for (const p of s.players) p.vel = { x: 0, y: 0 }
        const h = role(mine, 'FIXO')
        const far = role(mine, 'ALA_L')
        const pivot = role(mine, 'PIVOT')
        h.pos = { x: side * 5, y: 0 }
        far.pos = { x: -side * 8, y: 0 }
        pivot.pos = { x: 0, y: dir * 11 }
        role(mine, 'ALA_R').pos = { x: side * 6, y: -dir * 6 }
        // (Their men goal-side of ours; the ala on the far side out wide by his man, as in the video.)
        const weak = role(opp, -side * dir > 0 ? 'ALA_R' : 'ALA_L')
        const near = role(opp, weak.role === 'ALA_R' ? 'ALA_L' : 'ALA_R')
        weak.pos = { x: -side * 7, y: dir * 1.5 }
        near.pos = { x: side * 4.6, y: dir * 2.5 }
        role(opp, 'FIXO').pos = { x: 0, y: dir * 12.2 }
        role(opp, 'PIVOT').pos = { x: side * 3, y: -dir * 1 }
        Object.assign(s.ball, { ownerId: h.id, mode: 'controlled', inHands: false, z: 0, vz: 0 })
        s.ball.pos = { x: h.pos.x, y: dir * 0.4 }
        s.ball.vel = { x: 0, y: 0 }
        s.possessionTeam = 0
        inner.setControlled(h.id)
        for (let i = 0; i < 90 && s.ball.ownerId === h.id; i++) {
          for (const p of [far, pivot]) p.vel = { x: 0, y: 0 }
          sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: true }])
        }
        // (Measured 2.1 m from the middle; 4.7 m before the rule.)
        expect(-side * weak.pos.x).toBeLessThan(3)
        expect(Math.hypot(weak.pos.x - far.pos.x, weak.pos.y - far.pos.y)).toBeLessThan(8)
      }
  })

  it('a diamond with the ball in the middle, slanted with it out on a side', () => {
    const at = (r: 'ALA_L' | 'ALA_R', x: number) => diamondAnchor(r, 1, { x, y: 4 })
    expect(at('ALA_L', 0).y).toBeCloseTo(at('ALA_R', 0).y)
    expect(at('ALA_L', 0).x).toBeCloseTo(-at('ALA_R', 0).x)
    for (const x of [8, -8]) {
      const [l, r] = [at('ALA_L', x), at('ALA_R', x)]
      const [ballSide, other] = Math.abs(l.x - x) < Math.abs(r.x - x) ? [l, r] : [r, l]
      expect(ballSide.y).toBeGreaterThan(other.y + 1)
      expect(Math.abs(other.x)).toBeLessThan(1.5)
    }
  })

  it("at the opponents' kick-off the player's pivot goes on to the middle by himself, unless steered", () => {
    for (const x of [3.4, -3.4]) {
      const { sim, dir, mine, inner } = open(1)
      const pivot = mine.find((p) => p.role === 'PIVOT')!
      inner.beginRestart('kickoff', 1, { x: 0, y: 0 })
      inner.setControlled(pivot.id)
      pivot.pos = { x, y: -dir * 0.5 }
      pivot.vel = { x: 0, y: 0 }
      for (let i = 0; i < 150 && sim.state.phase === 'restart'; i++) sim.step()
      expect(Math.abs(pivot.pos.x)).toBeLessThan(0.6)
      expect(-dir * pivot.pos.y).toBeGreaterThan(3)
    }
  })
})
