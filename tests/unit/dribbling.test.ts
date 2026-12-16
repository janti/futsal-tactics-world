import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { passInterception } from '../../src/ai/BasicAI'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'

/** Human team 0 in open play: player 2 has the ball at (0, -12); everyone else is parked far away. */
function openPlay(seed = 5) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  s.phase = 'play'
  s.restart = null
  for (const o of s.players) {
    o.vel = { x: 0, y: 0 }
    if (o.role !== 'GK') o.pos = { x: o.id % 2 ? 9.5 : -9.5, y: 14 + (o.id % 3) }
  }
  const p = sim.player(2)
  p.pos = { x: 0, y: -12 }
  p.facing = Math.PI / 2
  s.controlledId = 2
  s.ball.ownerId = 2
  s.ball.mode = 'controlled'
  s.ball.pos = { x: 0, y: -11.6 }
  s.ball.vel = { x: 0, y: 0 }
  s.ball.z = 0
  s.ball.lastTouchTeam = 0
  s.ball.lastTouchId = 2
  s.possessionTeam = 0
  return { sim, s, p }
}

describe('touch-based dribbling', () => {
  it('sprinting knocks the ball ahead in touches and keeps it', () => {
    const { sim, s, p } = openPlay()
    let maxAhead = 0
    let minAhead = Infinity
    for (let i = 0; i < TICK_RATE * 2.5; i++) {
      // (The opponents held where they are: the touches, not a press, since a sprinting human's ball is
      // easier to win, 2026-12-13.)
      for (const o of s.players)
        if (o.team === 1 && o.role !== 'GK') o.pos = { x: o.id % 2 ? 9.5 : -9.5, y: 14 + (o.id % 3) }
      sim.step([{ type: 'Move', dir: { x: 0, y: 1 }, sprint: true, sole: false }])
      if (i > 40) {
        const ahead = s.ball.pos.y - p.pos.y
        maxAhead = Math.max(maxAhead, ahead)
        minAhead = Math.min(minAhead, ahead)
      }
    }
    expect(s.ball.ownerId).toBe(2)
    // X1.2 independent ball: a sprint touch runs well ahead (the X1 target 1-2 m), is caught up and
    // touched again. (Before, with the glued ball: 0.45-0.95 m.)
    expect(maxAhead).toBeGreaterThan(0.8)
    expect(maxAhead).toBeLessThan(2)
    expect(maxAhead - minAhead).toBeGreaterThan(0.3) // touch, roll, catch up, touch...
  })

  it('normal running keeps the ball close to the feet', () => {
    const { sim, s, p } = openPlay()
    let maxAhead = 0
    for (let i = 0; i < TICK_RATE * 2; i++) {
      sim.step([{ type: 'Move', dir: { x: 0, y: 1 }, sprint: false, sole: false }])
      if (i > 30) maxAhead = Math.max(maxAhead, Math.hypot(s.ball.pos.x - p.pos.x, s.ball.pos.y - p.pos.y))
    }
    expect(s.ball.ownerId).toBe(2)
    // X1.2: touched on, visibly off his feet but within a stride (the X1 target 0.55-0.95 m; was < 0.65
    // with the glued ball).
    expect(maxAhead).toBeGreaterThan(0.45)
    expect(maxAhead).toBeLessThan(0.95)
  })
})

describe('turning without the sprint (X1.2, the user 2026-12-16)', () => {
  it('a 90 degree turn either way at a run keeps the ball at his feet', () => {
    for (const side of [1, -1]) {
      const { sim, s, p } = openPlay()
      let worst = 0
      const legs = [
        { x: 0, y: 1 },
        { x: side, y: 0 },
        { x: 0, y: 1 },
        { x: -side, y: 0 },
        { x: 0, y: 1 },
      ]
      for (let i = 0; i < legs.length * 50; i++) {
        sim.step([{ type: 'Move', dir: legs[Math.floor(i / 50)]!, sprint: false, sole: false }])
        // (The opponents held where they are: only his turns are measured.)
        for (const o of s.players)
          if (o.team === 1 && o.role !== 'GK') o.pos = { x: o.id % 2 ? 9.5 : -9.5, y: 14 + (o.id % 3) }
        expect(s.ball.ownerId).toBe(2)
        if (i % 50 > 20) worst = Math.max(worst, Math.hypot(s.ball.pos.x - p.pos.x, s.ball.pos.y - p.pos.y))
      }
      // Settled after each turn: within the normal dribble (the X1 target 0.55-0.95 m).
      expect(worst).toBeLessThan(0.95)
    }
  })
})

describe('shielding', () => {
  it('holding the sole button with no direction turns the back to the nearest opponent', () => {
    const { sim, s, p } = openPlay()
    const opp = sim.player(7)
    opp.pos = { x: 0, y: -10.5 } // in front of him
    for (let i = 0; i < 40; i++) {
      opp.vel = { x: 0, y: 0 }
      opp.pos = { x: 0, y: -10.5 }
      sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: true }])
    }
    expect(Math.sin(p.facing)).toBeLessThan(-0.8) // now facing away (down, sim -y)
    // X1.2: the ball is stopped dead under his sole where it was; it is no longer swung round to his far
    // side by itself (dragging it there is a sole touch, X1.3).
    expect(Math.hypot(s.ball.vel.x - p.vel.x, s.ball.vel.y - p.vel.y)).toBeLessThan(0.5)
    expect(Math.hypot(s.ball.pos.x - p.pos.x, s.ball.pos.y - p.pos.y)).toBeLessThan(0.8)
  })
})

describe('first touch', () => {
  it('fast balls are sometimes controlled with a heavy touch that runs away from the receiver', () => {
    let heavy = 0
    let clean = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { sim, s } = openPlay(seed)
      s.ball.ownerId = null
      s.ball.mode = 'free'
      const r = sim.player(3)
      r.pos = { x: 0, y: 0 }
      r.vel = { x: 0, y: 0 }
      r.touchCooldown = 0
      sim.player(2).pos = { x: -6, y: -14 }
      s.controlledId = 2
      s.ball.pos = { x: 0, y: -6 }
      s.ball.vel = { x: 0, y: 19 } // a very hard pass (firm ones up to 12 m/s are taken cleanly)
      s.ball.lastTouchTeam = 0
      s.ball.lastTouchId = 2
      s.ball.intendedReceiverId = 3
      for (let i = 0; i < 40; i++) {
        sim.step()
        if (s.ball.ownerId === 3) {
          clean++
          break
        }
        if (s.ball.lastTouchId === 3 && s.ball.ownerId === null) {
          heavy++
          break
        }
      }
    }
    expect(heavy).toBeGreaterThan(2)
    expect(clean).toBeGreaterThan(heavy)
  })
})

describe('AI pass interception', () => {
  it('a defender near the path of a pass reads it; one far away does not', () => {
    const { sim, s } = openPlay()
    s.ball.ownerId = null
    s.ball.mode = 'free'
    s.ball.pos = { x: -6, y: 0 }
    s.ball.vel = { x: 9, y: 0 }
    s.ball.lastTouchTeam = 0
    s.ball.lastTouchId = 2
    s.ball.intendedReceiverId = 3
    sim.player(3).pos = { x: 6, y: 0 }
    const near = sim.player(7)
    near.pos = { x: -1, y: 0.8 } // close to the path: he gets there with time to spare
    const far = sim.player(8)
    far.pos = { x: 0, y: 9 }
    const cut = passInterception(s, near)
    expect(cut).not.toBeNull()
    expect(Math.abs(cut!.y)).toBeLessThan(0.2)
    expect(cut!.x).toBeLessThan(5.5)
    expect(passInterception(s, far)).toBeNull()
  })
})
