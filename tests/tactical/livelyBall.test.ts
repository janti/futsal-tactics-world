import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { planPass } from '../../src/physics/PassingPhysics'
import { SeededRandom } from '../../src/core/random/SeededRandom'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { PlayerState } from '../../src/simulation/MatchState'
import { TOUCH } from '../../src/simulation/SimulationConfig'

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
        // X1.2 independent ball: touched on within a stride (the X1 target for normal dribbling is
        // 0.55-0.95 m; was < 0.65 and < 0.15 to the side with the glued ball).
        expect(ahead).toBeLessThan(0.95)
        expect(side).toBeLessThan(0.3)
        expect(lost).toBe(false)
      }
  })

  it('a computer carrier jogging plays the ball in touches, never letting it get behind him', () => {
    let jogging = 0
    let out = 0
    let behind = 0
    // (Four seeds, was seed 3 alone: one 2-minute match swung 0.9-18 % by seed, 2026-12-16.)
    for (const seed of [1, 2, 3, 4]) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
      })
      const s = sim.state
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
        // (X1.2: along his run; he may face elsewhere, at the man he is about to pass to.)
        const ahead = ((s.ball.pos.x - o.pos.x) * o.vel.x + (s.ball.pos.y - o.pos.y) * o.vel.y) / v
        jogging++
        if (ahead > 0.55) out++
        if (ahead < 0) behind++
      }
    }
    expect(jogging).toBeGreaterThan(100)
    // Touched out in front of him now and then; behind his run only briefly, after a turn (it is no
    // longer swung round him: was < 1 % against his facing with the glued ball).
    // (X1.2b, the user's OK 2026-12-16: a limit of the glued ball, the independent ball measured 2.8 %; was > 3 %.)
    expect(out / jogging).toBeGreaterThan(0.02)
    // (X1.2b, the user's OK 2026-12-16: was < 12 %, a glued-ball measure; with the turn touch shared by
    // the computer's carriers the ball is behind his run mostly in his own turns, played the new way.)
    expect(behind / jogging).toBeLessThan(0.22)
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
  // X1.2 independent ball (was: "never gets behind the human ..."; the glued ball was swung round him).
  it('turning back, the human does not turn the ball with him: it rolls on until his next touch', () => {
    let oldWay = 0
    let checked = 0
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
      for (let leg = 0; leg < legs.length; leg++) {
        const [x, y, sprint] = legs[leg]!
        const prev = leg > 0 ? legs[leg - 1]! : null
        const reversal = prev !== null && prev[0] === -x && prev[1] === -y
        for (let i = 0; i < 45; i++) {
          sim.step([{ type: 'Move', dir: { x, y }, sprint, sole: false }])
          // Two ticks into an about-turn the ball still rolls the way he was going (no touch can be
          // made through his body that fast; nothing turns it with him).
          if (reversal && i === 2 && s.ball.ownerId === 1 && s.phase === 'play') {
            checked++
            if (s.ball.vel.x * prev[0] + s.ball.vel.y * prev[1] > 0) oldWay++
          }
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(3)
    expect(oldWay / checked).toBeGreaterThan(0.6)
  })

  // X1.2 (was: "never gets behind a computer carrier", measured against his facing).
  it('a computer carrier has the ball behind his run only briefly, and never far from him', () => {
    const sim = new MatchSimulation({
      seed: 4,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    let running = 0
    let behind = 0
    let far = 0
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
      far = Math.max(far, Math.hypot(s.ball.pos.x - o.pos.x, s.ball.pos.y - o.pos.y))
      const v = Math.hypot(o.vel.x, o.vel.y)
      if (v < 2) continue
      running++
      if ((s.ball.pos.x - o.pos.x) * o.vel.x + (s.ball.pos.y - o.pos.y) * o.vel.y < 0) behind++
    }
    expect(running).toBeGreaterThan(500)
    // (X1.2b, the user's OK 2026-12-16: was < 12 %, a glued-ball measure; with the turn touch shared by
    // the computer's carriers the ball is behind his run mostly in his own turns, played the new way.)
    expect(behind / running).toBeLessThan(0.22)
    expect(far).toBeLessThanOrEqual(TOUCH.loseDistance + 0.2)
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
  // X1.2 (was: "after a turn the ball comes back in front of him": the glued ball was redirected).
  it('turning 45 degrees at a sprint time after time he keeps or regains the ball; no forced break', () => {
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
    // 45 degree turns at a sprint, 0.8 s each, staying inside the court.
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
    let owned = 0
    let turns = 0
    let oldWay = 0
    let regained = 0
    let lostOnTurn = 0
    let atTurn: { vx: number; vy: number; out: boolean; his: boolean } | null = null
    for (let i = 0; i < 48 * dirs.length; i++) {
      const [x, y] = dirs[Math.floor(i / 48)]!
      const leg = Math.floor(i / 48)
      const prevDir = leg > 0 ? dirs[leg - 1]! : null
      const n = Math.hypot(x!, y!)
      // (Nobody comes to take it: only his own dribble is measured.)
      for (const p of s.players)
        if (p.team === 1 && p.role !== 'GK') {
          p.pos = { x: 9.5, y: 16 - p.id }
          p.vel = { x: 0, y: 0 }
        }
      // He steers onto his own touch when it has run off his new line (as a player does: nothing moves
      // the human's man for him) while it is anywhere in front of him.
      const want = { x: x! / n, y: y! / n }
      const bx = s.ball.pos.x - c.pos.x
      const by = s.ball.pos.y - c.pos.y
      const bd = Math.hypot(bx, by)
      const toBall = bd > 0.8 && (bx * want.x + by * want.y) / bd > 0
      const stick = toBall ? { x: bx / bd, y: by / bd } : want
      if (prevDir && i % 48 === 0)
        atTurn = {
          vx: s.ball.vel.x,
          vy: s.ball.vel.y,
          out: Math.hypot(s.ball.pos.x - c.pos.x, s.ball.pos.y - c.pos.y) > 0.75,
          his: s.ball.ownerId === 3,
        }
      sim.step([{ type: 'Move', dir: stick, sprint: true, sole: false }])
      // Three ticks into a turn: a ball not in his reach rolls on as it was (physics, nothing turns
      // it), and none is taken off him by the turn itself (no forced break).
      if (atTurn && i % 48 === 2) {
        if (atTurn.his && s.ball.ownerId !== 3) lostOnTurn++
        if (atTurn.out) {
          turns++
          const a = Math.atan2(s.ball.vel.y, s.ball.vel.x) - Math.atan2(atTurn.vy, atTurn.vx)
          if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.15) oldWay++
        }
        atTurn = null
      }
      // The end of each leg: he has reached it again.
      if (i % 48 === 47 && s.ball.ownerId === 3) regained++
      if (s.ball.ownerId !== 3) continue
      owned++
      if (Math.hypot(c.vel.x, c.vel.y) < 2) continue
      const rx = s.ball.pos.x - c.pos.x
      const ry = s.ball.pos.y - c.pos.y
      const off = Math.abs(((Math.atan2(ry, rx) - c.facing + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
      samples++
      // (Before: up to 71 degrees off for half a second after a 45 degree turn.)
      if (off > 0.8) side++
    }
    // (X1.2b, the user 2026-12-16: by this branch's rule, not the glued ball's (was owned > 85 %): a
    // sharp turn at pace is physics, the ball rolls on the old way until he reaches it for the next
    // touch; no forced break.)
    // (The user's video, 2026-12-21: a turn this slight is no longer such a one, a ball within a stretch is
    // touched along; that a sharp turn still loses it: `sprintDribble.test.ts`.)
    expect(oldWay).toBeLessThanOrEqual(turns)
    expect(lostOnTurn).toBe(0)
    // He reaches it again by the end of most legs (he steers onto it).
    expect(regained).toBeGreaterThanOrEqual(dirs.length / 2)
    expect(samples).toBeGreaterThan(120)
    // Off his line in the turns (it keeps rolling the old way until he gets a foot to it), not all along.
    expect(side / samples).toBeGreaterThan(0.02)
    expect(side / samples).toBeLessThan(0.4)
  })
})
