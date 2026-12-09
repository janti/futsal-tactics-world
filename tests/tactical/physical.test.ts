import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { PlayerState } from '../../src/simulation/MatchState'

/** Private parts of the simulation the tests drive directly. */
interface Inner {
  shoulderToShoulder(a: PlayerState, c: PlayerState, fresh: boolean): boolean
  blocking(runner: PlayerState, blocker: PlayerState, fresh: boolean): boolean
  holding(carrier: PlayerState, def: PlayerState, key: number, d: number): boolean
}

/** Open play with everybody out of the way; the ball loose at `ball`. */
function open(seed: number, ball = { x: 0, y: 0 }) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  for (const p of s.players)
    if (p.role !== 'GK') {
      p.pos = { x: p.team === 1 ? 9 : -9, y: (p.id - 5) * 2 }
      p.vel = { x: 0, y: 0 }
    }
  s.ball.ownerId = null
  s.ball.mode = 'free'
  s.ball.pos = { ...ball }
  s.ball.vel = { x: 0, y: 0 }
  return { sim, s, inner: sim as unknown as Inner }
}

const fouls = (sim: MatchSimulation) => sim.drainEvents().filter((e) => e.type === 'Foul').length

describe('physical play (PHYSICAL)', () => {
  it('side by side near the ball: the heavier, stronger man moves the other off his line, no foul', () => {
    const { sim, inner } = open(1)
    const a = sim.player(2)
    const c = sim.player(7)
    a.profile = { ...a.profile, weightKg: 85, attributes: { ...a.profile.attributes, strength: 90 } }
    c.profile = { ...c.profile, weightKg: 65, attributes: { ...c.profile.attributes, strength: 40 } }
    a.pos = { x: -0.3, y: 1 }
    c.pos = { x: 0.3, y: 1 }
    a.facing = c.facing = Math.PI / 2
    for (let i = 0; i < 30; i++) {
      a.vel = { x: a.vel.x, y: 5 }
      c.vel = { x: c.vel.x, y: 5 }
      expect(inner.shoulderToShoulder(a, c, i === 0)).toBe(false)
    }
    // Pushed apart sideways, the lighter man much more.
    expect(c.vel.x).toBeGreaterThan(0)
    expect(a.vel.x).toBeLessThan(0)
    expect(c.vel.x).toBeGreaterThan(-a.vel.x * 1.5)
    expect(fouls(sim)).toBe(0)
  })

  it('barging into a man from behind near the ball is now and then a pushing foul; closing slowly never', () => {
    const run = (closing: number) => {
      let n = 0
      for (let seed = 1; seed <= 400; seed++) {
        const { sim, inner } = open(seed)
        const front = sim.player(7)
        const back = sim.player(2)
        front.pos = { x: 0, y: 1 }
        front.facing = Math.PI / 2
        front.vel = { x: 0, y: 3 }
        back.pos = { x: 0, y: 0.4 }
        back.vel = { x: 0, y: 3 + closing }
        if (inner.shoulderToShoulder(back, front, true)) n++
      }
      return n
    }
    expect(run(4)).toBeGreaterThan(0)
    expect(run(4)).toBeLessThan(20)
    expect(run(1)).toBe(0)
  })

  it('off the ball a man in a runner’s way slows him; stepping into him is now and then a foul, standing never', () => {
    const run = (step: number) => {
      let n = 0
      let slowed = 0
      for (let seed = 1; seed <= 400; seed++) {
        const { sim, inner } = open(seed, { x: 0, y: -12 })
        const runner = sim.player(3)
        const blocker = sim.player(8)
        runner.pos = { x: 0, y: 4 }
        runner.vel = { x: 0, y: 5 }
        blocker.pos = { x: 0, y: 4.6 }
        blocker.vel = { x: 0, y: -step }
        if (inner.blocking(runner, blocker, true)) n++
        else if (runner.vel.y < 5) slowed++
      }
      return { n, slowed }
    }
    const stepping = run(2.5)
    expect(stepping.n).toBeGreaterThan(0)
    expect(stepping.n).toBeLessThan(30)
    const standing = run(0)
    expect(standing.n).toBe(0)
    expect(standing.slowed).toBe(400)
  })

  it('a carrier pulling away from the man on his back is slowed (holding)', () => {
    const { sim, s, inner } = open(1)
    const carrier = sim.player(7)
    const def = sim.player(2)
    carrier.pos = { x: 0, y: 2 }
    carrier.facing = Math.PI / 2
    s.ball.ownerId = 7
    s.ball.mode = 'controlled'
    def.pos = { x: 0, y: 1.4 }
    carrier.vel = { x: 0, y: 4 }
    inner.holding(carrier, def, 1, 0.6)
    expect(carrier.vel.y).toBeLessThan(4)
    expect(carrier.vel.y).toBeGreaterThan(3.8)
    // Beside him or out of reach: no holding.
    carrier.vel = { x: 0, y: 4 }
    def.pos = { x: 1.5, y: 2 }
    inner.holding(carrier, def, 1, 1.5)
    expect(carrier.vel.y).toBe(4)
  })

  it('no foul is called in the offender’s own penalty area', () => {
    let n = 0
    for (let seed = 1; seed <= 300; seed++) {
      const { sim, s, inner } = open(seed)
      const dir = s.teams[0].attackDir
      // Team 0's own area: its goal at -dir * 20.
      const runner = sim.player(7)
      const blocker = sim.player(2)
      runner.pos = { x: 0, y: -dir * 16 }
      runner.vel = { x: 0, y: -dir * 5 }
      blocker.pos = { x: 0, y: -dir * 16.6 }
      blocker.vel = { x: 0, y: dir * 2.5 }
      s.ball.pos = { x: 6, y: dir * 5 }
      if (inner.blocking(runner, blocker, true)) n++
    }
    expect(n).toBe(0)
  })
})
