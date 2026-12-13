import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { planPass } from '../../src/physics/PassingPhysics'
import { SeededRandom } from '../../src/core/random/SeededRandom'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { PlayerState } from '../../src/simulation/MatchState'

/** Private parts of the simulation the tests drive directly. */
interface Inner {
  setControlled(id: number): void
  kick(p: PlayerState, v: { x: number; y: number }, vz: number, spin: number, action: string): void
}

/** Open play, everybody out of the way: team 0 (human) attacks `dir`, the ball with player 1. */
function open(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  for (const p of s.players)
    if (p.role !== 'GK') {
      p.pos = { x: p.team === 1 ? 9 : -9, y: -dir * (17 - p.id * 0.5) }
      p.vel = { x: 0, y: 0 }
    }
  const carrier = sim.player(1)
  carrier.pos = { x: 0, y: -dir * 8 }
  carrier.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2
  s.ball.ownerId = 1
  s.ball.mode = 'controlled'
  s.ball.pos = { x: 0, y: -dir * 7.6 }
  s.ball.vel = { x: 0, y: 0 }
  s.ball.lastTouchTeam = 0
  s.possessionTeam = 0
  const inner = sim as unknown as Inner
  inner.setControlled(1)
  return { sim, s, dir, carrier, inner }
}

/**
 * The human runs straight up the court with the ball for `seconds` (a sprint or a jog), an opponent kept
 * `beside` m to his side (no challenges from him) or nobody near. Returns the furthest the ball got
 * ahead of him, the furthest to his side, and whether a touch got away from him.
 */
function run(seed: number, beside: number | null, sprint: boolean, seconds = 2) {
  const { sim, s, dir, carrier } = open(seed)
  const marker = sim.player(7)
  let ahead = 0
  let side = 0
  let lost = false
  for (let i = 0; i < 60 * seconds && !lost; i++) {
    if (beside !== null) {
      marker.pos = { x: carrier.pos.x + beside, y: carrier.pos.y }
      marker.vel = { ...carrier.vel }
      marker.touchCooldown = 1
      marker.tackleCooldown = 1
    }
    sim.step([{ type: 'Move', dir: { x: 0, y: dir }, sprint, sole: false }])
    if (s.ball.ownerId === 1) {
      ahead = Math.max(ahead, (s.ball.pos.y - carrier.pos.y) * dir)
      side = Math.max(side, Math.abs(s.ball.pos.x - carrier.pos.x))
    } else lost = s.ball.lastTouchId === 1 && s.phase === 'play'
  }
  return { ahead, side, lost }
}

describe('a livelier ball (LIVELY_BALL)', () => {
  it("the human's man keeps the close dribble at a jog, even with an opponent at his side", () => {
    for (const seed of [1, 2, 3, 4])
      for (const beside of [null, 0.75]) {
        const { ahead, side, lost } = run(seed, beside, false)
        // (Was < 0.55: the human's close dribble is looser since 2026-12-13, `HUMAN_DRIBBLE`, the user;
        // 0.59 measured. Loosened, said to the user.)
        expect(ahead).toBeLessThan(0.65)
        expect(side).toBeLessThan(0.15)
        expect(lost).toBe(false)
      }
  })

  it('a computer carrier jogging plays the ball in touches, never letting it get behind him', () => {
    const sim = new MatchSimulation({
      seed: 3,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    let jogging = 0
    let out = 0
    let behind = 0
    let prevOwner: number | null = null
    for (let i = 0; i < 60 * 120; i++) {
      sim.step()
      const o = s.ball.ownerId !== null ? s.players[s.ball.ownerId]! : null
      // (Not the tick he takes it: a loose ball run onto at pace is met beside him, then put in front.)
      const first = s.ball.ownerId !== prevOwner
      prevOwner = s.ball.ownerId
      if (first) continue
      if (!o || o.role === 'GK' || o.sprint || s.phase !== 'play' || s.ball.mode !== 'controlled') continue
      const v = Math.hypot(o.vel.x, o.vel.y)
      if (v < 3.4) continue
      const f = { x: Math.cos(o.facing), y: Math.sin(o.facing) }
      const ahead = (s.ball.pos.x - o.pos.x) * f.x + (s.ball.pos.y - o.pos.y) * f.y
      jogging++
      if (ahead > 0.55) out++
      if (ahead < 0) behind++
    }
    expect(jogging).toBeGreaterThan(100)
    // Out in front of him now and then (the close dribble: about 0.45 m at most), never behind him.
    expect(out / jogging).toBeGreaterThan(0.03)
    expect(behind / jogging).toBeLessThan(0.01)
  })

  it('a sprint touch with an opponent at his side now and then gets away from the human', () => {
    let lost = 0
    for (let seed = 1; seed <= 30; seed++) if (run(seed, 0.75, true).lost) lost++
    // Some, not many (the human's touches go astray at 0.3 of the rate: the fun stays).
    expect(lost).toBeGreaterThan(0)
    expect(lost).toBeLessThan(10)
  })

  it('a firm pass received with an opponent at him now and then bounces off the foot', () => {
    const run = (marked: boolean) => {
      let heavy = 0
      for (let seed = 1; seed <= 40; seed++) {
        const { sim, s, dir, carrier, inner } = open(seed)
        const receiver = sim.player(4)
        receiver.pos = { x: 0, y: carrier.pos.y + dir * 8 }
        receiver.vel = { x: 0, y: 0 }
        if (marked) sim.player(7).pos = { x: 0.9, y: receiver.pos.y }
        inner.kick(carrier, { x: 0, y: dir * 11 }, 0, 0, 'pass')
        s.ball.intendedReceiverId = 4
        for (let i = 0; i < 90 && s.ball.ownerId === null && s.ball.lastTouchId !== 4; i++) sim.step()
        if (s.ball.lastTouchId === 4 && s.ball.ownerId === null) heavy++
      }
      return heavy
    }
    const marked = run(true)
    expect(marked).toBeGreaterThan(0)
    expect(marked).toBeLessThan(16)
    expect(run(false)).toBe(0)
  })

  it("the computer's pass has a pace error; the human's pass does not", () => {
    const { s, dir, carrier } = open(1)
    const receiver = s.players[4]!
    receiver.pos = { x: 0, y: carrier.pos.y + dir * 10 }
    const paces = (human: boolean) => {
      s.controlledId = human ? 1 : 2
      const out = new Set<number>()
      for (let k = 0; k < 20; k++)
        out.add(
          Math.round(
            planPass(s, carrier, { x: 0, y: dir }, false, new SeededRandom(k), receiver).speed * 100,
          ),
        )
      return out.size
    }
    expect(paces(false)).toBeGreaterThan(5)
    expect(paces(true)).toBe(1)
  })
})

describe('the ball at the carrier', () => {
  /** How far behind his front (m) the ball got: < 0 is behind him. */
  const frontOf = (o: PlayerState, b: { x: number; y: number }) =>
    (b.x - o.pos.x) * Math.cos(o.facing) + (b.y - o.pos.y) * Math.sin(o.facing)

  it('never gets behind the human dribbling, turning back or sprinting from side to side', () => {
    let worst = Infinity
    for (const seed of [1, 2, 3]) {
      const { sim, s, dir } = open(seed)
      const legs: [number, number, boolean][] = [
        [0, dir, false],
        [0, -dir, false],
        [1, 0, true],
        [-1, 0, true],
        [0, dir, true],
        [0, -dir, true],
        [1, dir, false],
        [-1, -dir, true],
      ]
      for (const [x, y, sprint] of legs)
        for (let i = 0; i < 45; i++) {
          sim.step([{ type: 'Move', dir: { x, y }, sprint, sole: false }])
          // (Open play only: a ball that got away and ran out is placed for the kick-in, where he stands
          // behind it; the rule is for open play, 2026-12-12.)
          if (s.ball.ownerId === 1 && s.ball.mode === 'controlled' && s.phase === 'play')
            worst = Math.min(worst, frontOf(sim.player(1), s.ball.pos))
        }
    }
    expect(worst).toBeGreaterThanOrEqual(0)
  })

  it('never gets behind a computer carrier', () => {
    const sim = new MatchSimulation({
      seed: 4,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    let worst = Infinity
    let last: number | null = null
    for (let i = 0; i < 60 * 120; i++) {
      sim.step()
      const o = s.ball.ownerId !== null ? s.players[s.ball.ownerId]! : null
      const first = o?.id !== last // (the tick he gets it: it arrives from where it came)
      last = o?.id ?? null
      if (
        !o ||
        first ||
        o.role === 'GK' ||
        s.ball.mode !== 'controlled' ||
        s.ball.inHands ||
        s.phase !== 'play'
      )
        continue
      worst = Math.min(worst, frontOf(o, s.ball.pos))
    }
    expect(worst).toBeGreaterThanOrEqual(0)
  })
})

describe('the computer kicks the ball at his feet', () => {
  it('every shot and pass in open play goes off with the ball within reach of him', () => {
    let kicks = 0
    let worst = 0
    for (const seed of [1, 2]) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
      })
      const s = sim.state
      for (let i = 0; i < 60 * 120; i++) {
        const o = s.ball.ownerId !== null ? s.players[s.ball.ownerId]! : null
        const d = o ? Math.hypot(s.ball.pos.x - o.pos.x, s.ball.pos.y - o.pos.y) : 0
        const play = s.phase === 'play'
        sim.step()
        for (const e of sim.drainEvents())
          if ((e.type === 'ShotTaken' || e.type === 'PassStarted') && o && e.playerId === o.id && play) {
            kicks++
            worst = Math.max(worst, d)
          }
      }
    }
    expect(kicks).toBeGreaterThan(100)
    expect(worst).toBeLessThan(0.85)
  })
})

describe('the human sprint dribble through turns', () => {
  it('after a turn the ball comes back in front of him instead of rolling on at his side', () => {
    const sim = new MatchSimulation({ seed: 1, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
    const s = sim.state
    for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
    s.phase = 'play'
    s.restart = null
    for (const p of s.players)
      if (p.role !== 'GK') {
        p.pos = { x: p.team ? 9.5 : -9.5, y: (p.id % 5) * 3 - 6 }
        p.vel = { x: 0, y: 0 }
      }
    const c = sim.player(3)
    c.pos = { x: -4, y: -8 }
    Object.assign(s.ball, {
      ownerId: 3,
      mode: 'controlled',
      pos: { x: -3.6, y: -8 },
      vel: { x: 0, y: 0 },
      z: 0,
    })
    s.possessionTeam = 0
    ;(sim as unknown as Inner).setControlled(3)
    // 45 and 90 degree turns at a sprint, 0.8 s each, staying inside the court.
    const dirs = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ]
    let samples = 0
    let side = 0
    for (let i = 0; i < 48 * dirs.length; i++) {
      const [x, y] = dirs[Math.floor(i / 48)]!
      const n = Math.hypot(x!, y!)
      // (Nobody comes to take it: only his own dribble is measured.)
      for (const p of s.players)
        if (p.team === 1 && p.role !== 'GK') {
          p.pos = { x: 9.5, y: 16 - p.id }
          p.vel = { x: 0, y: 0 }
        }
      sim.step([{ type: 'Move', dir: { x: x! / n, y: y! / n }, sprint: true, sole: false }])
      expect(s.ball.ownerId).toBe(3)
      if (Math.hypot(c.vel.x, c.vel.y) < 2) continue
      const rx = s.ball.pos.x - c.pos.x
      const ry = s.ball.pos.y - c.pos.y
      const off = Math.abs(((Math.atan2(ry, rx) - c.facing + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
      samples++
      // (Before: up to 71 degrees off for half a second after a 45 degree turn.)
      if (off > 0.8) side++
    }
    expect(samples).toBeGreaterThan(150)
    expect(side / samples).toBeLessThan(0.03)
  })
})
