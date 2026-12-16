import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { passInterception } from '../../src/ai/BasicAI'
import { PLAYER, TICK_RATE } from '../../src/simulation/SimulationConfig'
import { maxSpeedFor } from '../../src/physics/PlayerPhysics'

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
    // X1.2 independent ball: a sprint touch runs well ahead, is caught up and touched again. (Before, with
    // the glued ball: 0.45-0.95 m. Was > 0.8: the user asked for shorter sprint touches, 2026-12-16;
    // 0.77 m measured.)
    expect(maxAhead).toBeGreaterThan(0.7)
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
    // X1.3: rolled under his sole to the far side from the opponent (a touch, not swung round with him).
    expect(s.ball.pos.y).toBeLessThan(p.pos.y)
    expect(Math.hypot(s.ball.pos.x - p.pos.x, s.ball.pos.y - p.pos.y)).toBeLessThan(0.6)
  })
})

describe('on the sole (X1.3)', () => {
  /** He runs up the court for `run` ticks, then plays the given sole moves; opponents held far off. */
  function sole(moves: { dir: { x: number; y: number }; ticks: number; sole: boolean }[], run = 40) {
    const { sim, s, p } = openPlay()
    const all = [{ dir: { x: 0, y: 1 }, ticks: run, sole: false }, ...moves]
    const trace: {
      ball: { x: number; y: number }
      abs: { x: number; y: number }
      vel: { x: number; y: number }
      owned: boolean
    }[] = []
    for (const m of all)
      for (let i = 0; i < m.ticks; i++) {
        for (const o of s.players)
          if (o.team === 1 && o.role !== 'GK') o.pos = { x: o.id % 2 ? 9.5 : -9.5, y: 14 + (o.id % 3) }
        sim.step([{ type: 'Move', dir: m.dir, sprint: false, sole: m.sole }])
        trace.push({
          ball: { x: s.ball.pos.x - p.pos.x, y: s.ball.pos.y - p.pos.y },
          abs: { ...s.ball.pos },
          vel: { x: s.ball.vel.x - p.vel.x, y: s.ball.vel.y - p.vel.y },
          owned: s.ball.ownerId === 2,
        })
      }
    return trace
  }

  it('releasing the stick on the sole stops the ball dead at his feet', () => {
    const t = sole([{ dir: { x: 0, y: 0 }, ticks: 40, sole: true }])
    const end = t[t.length - 1]!
    expect(end.owned).toBe(true)
    expect(Math.hypot(end.vel.x, end.vel.y)).toBeLessThan(0.3)
    expect(Math.hypot(end.ball.x, end.ball.y)).toBeLessThan(0.8)
  })

  it('on the sole he drags it from side to side, keeping it', () => {
    const t = sole(
      [
        { dir: { x: 0, y: 0 }, ticks: 20, sole: true },
        { dir: { x: -1, y: 0 }, ticks: 25, sole: true },
        { dir: { x: 1, y: 0 }, ticks: 25, sole: true },
      ],
      30,
    )
    const stopped = t[30 + 19]!
    const left = t[30 + 20 + 24]!
    const right = t[t.length - 1]!
    expect(t.slice(30).every((x) => x.owned)).toBe(true)
    // Rolled to the left, then back across to the right, staying within his reach.
    expect(left.abs.x).toBeLessThan(stopped.abs.x - 0.3)
    expect(right.abs.x).toBeGreaterThan(left.abs.x + 0.3)
    expect(Math.hypot(right.ball.x, right.ball.y)).toBeLessThan(0.8)
  })

  it('running up, the stick back on the sole pulls the ball back with him', () => {
    const t = sole([{ dir: { x: 0, y: -1 }, ticks: 20, sole: true }])
    const end = t[t.length - 1]!
    expect(end.owned).toBe(true)
    // Within a third of a second the ball is going back down the court with him.
    expect(t[40 + 19]!.abs.y).toBeLessThan(t[40 + 5]!.abs.y)
    expect(Math.hypot(end.ball.x, end.ball.y)).toBeLessThan(0.8)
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

describe('analog triggers (X1.4)', () => {
  it('a half-pressed RT gives a pace between his run and sprint; a half LT between his run and the sole', () => {
    const { p } = openPlay()
    const at = (sprint: boolean, sole: boolean, sprintAmount: number, soleAmount: number) =>
      maxSpeedFor(Object.assign(p, { sprint, sole, sprintAmount, soleAmount }), true, true)
    const run = at(false, false, 1, 1)
    const full = at(true, false, 1, 1)
    const half = at(true, false, 0.5, 1)
    expect(half).toBeGreaterThan(run + 0.3)
    expect(half).toBeLessThan(full - 0.3)
    const sole = at(false, true, 1, 1)
    const halfSole = at(false, true, 1, 0.5)
    expect(sole).toBe(PLAYER.soleSpeed)
    expect(halfSole).toBeGreaterThan(sole + 0.3)
    expect(halfSole).toBeLessThan(run - 0.3)
  })
})

describe('right stick touches (X1.5)', () => {
  /** Running up the court, then his own touch `dir` (sim space), opponents held off. */
  function flick(dir: { x: number; y: number }) {
    const { sim, s, p } = openPlay()
    const hold = () => {
      for (const o of s.players)
        if (o.team === 1 && o.role !== 'GK') o.pos = { x: o.id % 2 ? 9.5 : -9.5, y: 14 + (o.id % 3) }
    }
    for (let i = 0; i < 40; i++) {
      hold()
      sim.step([{ type: 'Move', dir: { x: 0, y: 1 }, sprint: false, sole: false }])
    }
    let played = -1
    for (let i = 0; i < 30 && played < 0; i++) {
      hold()
      const v = { ...s.ball.vel }
      sim.step([
        { type: 'Move', dir: { x: 0, y: 1 }, sprint: false, sole: false },
        ...(i === 0 ? [{ type: 'Touch' as const, dir }] : []),
      ])
      if (
        Math.hypot(s.ball.vel.x - v.x, s.ball.vel.y - v.y) > 0.8 ||
        (dir.x === 0 && dir.y === 0 && Math.hypot(s.ball.vel.x, s.ball.vel.y) < 0.01)
      )
        played = i
    }
    const rel = { x: s.ball.vel.x - p.vel.x, y: s.ball.vel.y - p.vel.y }
    return { played, rel, ball: s.ball, owned: s.ball.ownerId === 2 }
  }

  it('a flick aside pushes the ball off to that side, still his', () => {
    for (const side of [1, -1]) {
      const r = flick({ x: side, y: 0 })
      expect(r.played).toBeGreaterThanOrEqual(0)
      expect(r.owned).toBe(true)
      expect(r.rel.x * side).toBeGreaterThan(1.5)
      expect(Math.abs(r.rel.y)).toBeLessThan(1)
    }
  })

  it('a flick back drags the ball back past him; a stop leaves it dead', () => {
    const back = flick({ x: 0, y: -1 })
    expect(back.played).toBeGreaterThanOrEqual(0)
    expect(back.rel.y).toBeLessThan(-1.5)
    const stop = flick({ x: 0, y: 0 })
    expect(stop.played).toBeGreaterThanOrEqual(0)
    expect(Math.hypot(stop.ball.vel.x, stop.ball.vel.y)).toBeLessThan(0.01)
  })
})

describe('the human first touch (X1.6)', () => {
  /** A pass rolling up the court to the human's man 2 at 8 m/s; he holds the stick `dir`. */
  function receive(dir: { x: number; y: number }, sprint: boolean, seed = 1) {
    const { sim, s, p } = openPlay(seed)
    p.vel = { x: 0, y: 0 }
    Object.assign(s.ball, {
      ownerId: null,
      mode: 'free',
      pos: { x: p.pos.x, y: p.pos.y - 5 },
      vel: { x: 0, y: 8 },
      z: 0,
      lastTouchTeam: 0,
      lastTouchId: 3,
      lastKickerId: 3,
      intendedReceiverId: 2,
      isShot: false,
    })
    for (let i = 0; i < 60 && s.ball.ownerId !== 2; i++) {
      for (const o of s.players)
        if (o.team === 1 && o.role !== 'GK') o.pos = { x: o.id % 2 ? 9.5 : -9.5, y: 14 + (o.id % 3) }
      sim.step([{ type: 'Move', dir, sprint, sole: false }])
    }
    expect(s.ball.ownerId).toBe(2)
    return { x: s.ball.vel.x - p.vel.x, y: s.ball.vel.y - p.vel.y }
  }

  it('the stick aside takes the ball that way; with the sprint it goes further; no stick cushions it', () => {
    let side = 0
    let longer = 0
    for (let seed = 1; seed <= 6; seed++) {
      const n = receive({ x: 1, y: 0 }, false, seed)
      const l = receive({ x: 1, y: 0 }, true, seed)
      if (n.x > 1 && Math.abs(n.y) < n.x) side++
      if (Math.hypot(l.x, l.y) > Math.hypot(n.x, n.y) + 0.8) longer++
    }
    expect(side).toBeGreaterThanOrEqual(5)
    expect(longer).toBeGreaterThanOrEqual(5)
    const still = receive({ x: 0, y: 0 }, false)
    expect(Math.hypot(still.x, still.y)).toBeLessThan(2)
  })
})

describe('defending (X1.7)', () => {
  /** The computer's carrier 7 with his ball `ahead` m in front of him; the human's man 2 `gap` m from it. */
  function poke(ahead: number, gap: number, seed = 1) {
    const { sim, s } = openPlay(seed)
    const c = sim.player(7)
    const h = sim.player(2)
    for (const o of s.players)
      if (o.id !== 7 && o.id !== 2 && o.role !== 'GK') o.pos = { x: (o.id % 2 ? 1 : -1) * 9, y: 15 }
    c.pos = { x: 0, y: 0 }
    c.vel = { x: 0, y: -2 }
    c.facing = -Math.PI / 2
    s.controlledId = 2
    Object.assign(s.ball, {
      ownerId: 7,
      mode: 'controlled',
      pos: { x: 0, y: -ahead },
      vel: { x: 0, y: -2 },
      z: 0,
    })
    s.ball.lastTouchTeam = 1
    s.possessionTeam = 1
    h.pos = { x: 0, y: -ahead - gap }
    h.vel = { x: 0, y: 0 }
    h.touchCooldown = 0
    sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: false }])
    return sim.drainEvents().some((e) => e.type === 'BallIntercepted' && e.playerId === 2)
  }

  it("the human's man pokes away a ball the carrier has let out of his reach, from a stretch", () => {
    let won = 0
    for (let seed = 1; seed <= 6; seed++) if (poke(1.1, 0.75, seed)) won++
    expect(won).toBe(6)
    // (Within the carrier's reach it is no poke: a close-contact challenge, mostly not won at once.)
    let close = 0
    for (let seed = 1; seed <= 6; seed++) if (poke(0.5, 0.75, seed)) close++
    expect(close).toBe(0)
  })

  it('without the ball the sole button is a jockey: quicker than the sole dribble, slower than a run', () => {
    const { sim, s, p } = openPlay()
    const c = sim.player(7)
    s.possessionTeam = 1
    // (Manual switching: he stays the one controlled.)
    s.control = { ...s.control, defensiveSwitch: 'manual' }
    let top = 0
    for (let i = 0; i < 90; i++) {
      c.pos = { x: 8, y: 10 }
      c.vel = { x: 0, y: 0 }
      Object.assign(s.ball, { ownerId: 7, mode: 'controlled', pos: { x: 8, y: 9.6 }, vel: { x: 0, y: 0 } })
      sim.step([{ type: 'Move', dir: { x: 1, y: 0 }, sprint: false, sole: true }])
      top = Math.max(top, Math.hypot(p.vel.x, p.vel.y))
    }
    expect(top).toBeGreaterThan(PLAYER.soleSpeed + 0.8)
    expect(top).toBeLessThanOrEqual(PLAYER.jockeySpeed + 0.05)
  })
})
