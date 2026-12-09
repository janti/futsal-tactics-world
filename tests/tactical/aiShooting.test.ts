import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/** A computer carrier (team 1) `d` m out in front of goal, the defenders far back up the court. */
function oneOnNobody(seed: number, d: number, x = 0) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[1].attackDir
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = { x: (p.id % 5) * 3 - 6, y: -dir * (p.team === 1 ? 2 : 6) }
  }
  const c = sim.player(8)
  c.pos = { x, y: dir * (20 - d) }
  c.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2
  Object.assign(s.ball, {
    ownerId: 8,
    mode: 'controlled',
    pos: { x, y: c.pos.y + dir * 0.4 },
    vel: { x: 0, y: 0 },
  })
  Object.assign(s.ball, { lastTouchTeam: 1, lastTouchId: 8, z: 0, inHands: false })
  s.possessionTeam = 1
  return { sim, s, dir }
}

describe('the computer works a closer chance', () => {
  it('a ball into his stride 11 m out with nobody in the way: no first-time shot, he takes it in', () => {
    const shotsFrom: number[] = []
    for (let seed = 1; seed <= 12; seed++) {
      const { sim, s, dir } = oneOnNobody(seed, 11, seed % 3 === 0 ? 2 : 0)
      // (Just received from a run: he would strike it first time.)
      sim.player(8).aiSetPieceTimer = 1.2
      for (let i = 0; i < 60 * 3; i++) {
        const c = sim.player(8)
        const from = Math.hypot(c.pos.x, c.pos.y - dir * 20)
        sim.step()
        if (sim.drainEvents().some((e) => e.type === 'ShotTaken')) {
          shotsFrom.push(from)
          break
        }
        if (s.ball.ownerId !== 8) break
      }
    }
    expect(shotsFrom.length).toBeGreaterThan(8)
    // (Before: shots from 10-11 m with the whole goal to aim at.)
    expect(Math.max(...shotsFrom)).toBeLessThan(8)
  })
})
