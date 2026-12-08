import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'
import { dist } from '../../src/core/math/vec2'

/** The human (team 0) on the ball at `depth` m from the goal he attacks, facing `facingUp` or his own goal. */
function humanOnBall(seed: number, depth: number, facingUp: boolean) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  sim.step()
  const s = sim.state
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const at = (x: number, d: number) => ({ x, y: dir * (20 - d) })
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = at((p.id % 5) * 3 - 6, p.team === 0 ? depth + 6 : depth - 8)
  }
  const h = s.players.find((p) => p.team === 0 && p.role !== 'GK')!
  h.pos = at(0, depth)
  h.facing = Math.atan2(facingUp ? dir : -dir, 0)
  s.controlledId = h.id
  s.ball.ownerId = h.id
  s.ball.mode = 'controlled'
  s.ball.pos = { ...h.pos }
  s.ball.vel = { x: 0, y: 0 }
  s.ball.z = 0
  s.ball.lastTouchTeam = 0
  s.ball.lastTouchId = h.id
  s.possessionTeam = 0
  sim.drainEvents()
  return { sim, s, h }
}

describe('press on the human carrier', () => {
  it('standing still with the ball: the computer comes and wins it (before: never in 10 s)', () => {
    let won = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, s, h } = humanOnBall(seed, 28, true)
      for (let i = 0; i < TICK_RATE * 4 && s.ball.ownerId === h.id; i++) {
        h.facing = Math.atan2(s.teams[0].attackDir, 0)
        sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: false }])
      }
      if (s.ball.ownerId !== h.id) won++
    }
    expect(won).toBeGreaterThanOrEqual(5)
  })

  it('back turned in his attacking half: a defender goes onto his back and stabs round him (before: never)', () => {
    let won = 0
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { sim, s, h } = humanOnBall(seed, 12, false)
      let closest = Infinity
      for (let i = 0; i < TICK_RATE * 5 && s.ball.ownerId === h.id; i++) {
        // (He shields on the sole, slowly moving across, still facing his own goal.)
        h.facing = Math.atan2(-s.teams[0].attackDir, 0)
        sim.step([{ type: 'Move', dir: { x: 0.3, y: 0 }, sprint: false, sole: true }])
        for (const o of s.players)
          if (o.team === 1 && o.role !== 'GK') closest = Math.min(closest, dist(o.pos, h.pos))
      }
      expect(closest).toBeLessThan(1.0)
      if (s.ball.ownerId !== h.id) won++
    }
    // (Shielding still keeps it some of the time.)
    expect(won).toBeGreaterThanOrEqual(3)
    expect(won).toBeLessThan(8)
  })
})
