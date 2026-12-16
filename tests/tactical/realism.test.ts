import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { planPass } from '../../src/physics/PassingPhysics'
import { SeededRandom } from '../../src/core/random/SeededRandom'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TOUCH } from '../../src/simulation/SimulationConfig'
import type { PlayerState } from '../../src/simulation/MatchState'
import { crossCourtRisky } from '../../src/ai/passing'

/** Open play with nobody near: everybody but the keepers far up the court (y = 8). */
function open(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  for (const o of s.players) {
    o.vel = { x: 0, y: 0 }
    if (o.role !== 'GK') o.pos = { x: (o.id - 5) * 2.5, y: 8 }
  }
  // The keeper defending y = -20.
  const gk = s.players.find((p) => p.role === 'GK' && s.teams[p.team].attackDir === 1)!
  gk.pos = { x: 0, y: -19.3 }
  s.controlledId = s.players.find((p) => p.team === 0 && p.role !== 'GK' && p.id !== gk.id)!.id
  return { sim, s, gk }
}

function giveBall(sim: MatchSimulation, p: PlayerState, at: { x: number; y: number }) {
  const s = sim.state
  p.pos = { ...at }
  p.facing = -Math.PI / 2
  s.ball.ownerId = p.id
  s.ball.mode = 'controlled'
  s.ball.inHands = false
  s.ball.pos = { x: at.x, y: at.y - 0.4 }
  s.ball.vel = { x: 0, y: 0 }
  s.ball.z = 0
  s.ball.lastTouchTeam = p.team
  s.ball.lastTouchId = p.id
  s.possessionTeam = p.team
}

describe('realism fixes (the user, 2026-12-11)', () => {
  it('a carried ball stays within touching distance, never carried metres ahead', () => {
    const sim = new MatchSimulation({
      seed: 2,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    let far = 0
    let fast = 0
    let owned = 0
    let loose = 0
    let beside = 0
    for (let i = 0; i < 60 * 150; i++) {
      sim.step()
      const b = s.ball
      if (b.ownerId === null || s.phase !== 'play') continue
      const o = sim.player(b.ownerId)
      const d = Math.hypot(b.pos.x - o.pos.x, b.pos.y - o.pos.y)
      far = Math.max(far, d)
      if (o.role !== 'GK') {
        owned++
        if (d > 1.5) loose++
        // (X1.2: against his run, not his facing; the ball is not swung round with him any more.)
        const v = Math.hypot(o.vel.x, o.vel.y)
        if (v > 2 && ((b.pos.x - o.pos.x) * o.vel.x + (b.pos.y - o.pos.y) * o.vel.y) / (d * v) < -0.3)
          beside++
      }
      fast = Math.max(fast, Math.hypot(b.vel.x - o.vel.x, b.vel.y - o.vel.y))
    }
    // (Before: up to 2.3 m, and a ball swung round him left at 47 m/s.)
    expect(far).toBeLessThan(TOUCH.loseDistance + 0.2)
    expect(fast).toBeLessThan(12)
    // X1.2 independent ball: off his feet between touches, but rarely over 1.5 m, and rarely well
    // behind his run (with the glued ball: > 0.75 m under 1.2 % and round at his side under 1 %).
    expect(loose / owned).toBeLessThan(0.07)
    expect(beside / owned).toBeLessThan(0.08)
  })

  it('a ball from wing to wing is played only with the lane wide open', () => {
    const { s } = open(1)
    const team = 1
    const from = { x: -7, y: 0 }
    const to = { x: 7, y: 2 }
    for (const p of s.players) if (p.team !== team && p.role !== 'GK') p.pos = { x: p.id * 0.5 - 8, y: 15 }
    expect(crossCourtRisky(s, team, from, to)).toBe(false)
    // One of them near the middle of the line.
    s.players.find((p) => p.team !== team && p.role !== 'GK')!.pos = { x: 0.5, y: 2.6 }
    expect(crossCourtRisky(s, team, from, to)).toBe(true)
    // Not a wing-to-wing ball: no extra check.
    expect(crossCourtRisky(s, team, { x: -1, y: 0 }, to)).toBe(false)
  })

  it("a teammate's firm pass is cushioned by the first touch", () => {
    const { sim, s } = open(1)
    const r = sim.player(3)
    r.pos = { x: 0, y: 0 }
    r.facing = -Math.PI / 2
    s.ball.ownerId = null
    s.ball.mode = 'free'
    s.ball.pos = { x: 0, y: 3 }
    s.ball.vel = { x: 0, y: -11 }
    s.ball.lastTouchTeam = r.team
    s.ball.lastTouchId = 2
    s.ball.intendedReceiverId = r.id
    for (let i = 0; i < 30 && s.ball.ownerId !== r.id; i++) sim.step()
    expect(s.ball.ownerId).toBe(r.id)
    for (let i = 0; i < 20; i++) {
      sim.step()
      if (s.ball.ownerId === r.id)
        expect(Math.hypot(s.ball.pos.x - r.pos.x, s.ball.pos.y - r.pos.y)).toBeLessThan(1.3)
    }
  })

  it('the keeper comes out at an attacker through on goal even with a chaser on his back', () => {
    const { sim, s, gk } = open(1)
    const att = s.players.find((p) => p.team !== gk.team && p.role !== 'GK')!
    const chaser = s.players.find((p) => p.team === gk.team && p.role !== 'GK')!
    let deepest = 0
    for (let i = 0; i < 90; i++) {
      giveBall(sim, att, { x: 1, y: -12 })
      chaser.pos = { x: 1, y: -11 }
      chaser.vel = { x: 0, y: 0 }
      chaser.touchCooldown = 1
      chaser.tackleCooldown = 1
      sim.step()
      deepest = Math.max(deepest, Math.abs(gk.pos.y + 20))
    }
    // (Before: 1.1 m, the chaser's pressure cancelled the narrowing.)
    expect(deepest).toBeGreaterThan(1.9)
  })

  it('a ball off his own side rolling past the post is kept in by the keeper', () => {
    for (const [sx, sy, tx, sp] of [
      [-4, -13, -2.5, 7],
      [5, -14, 2.8, 8],
      [0, -9, 2.4, 9],
      [4, -10, 2, 10],
    ] as const) {
      const { sim, s, gk } = open(3)
      // The keeper a little over to the other side; an opponent out wide, not first to it.
      // (Before: these four went out for a corner.)
      gk.pos = { x: -Math.sign(tx) * 0.9, y: -19.2 }
      s.players.find((p) => p.team !== gk.team && p.role !== 'GK')!.pos = { x: Math.sign(tx) * 7, y: -11 }
      const b = s.ball
      b.ownerId = null
      b.mode = 'free'
      b.inHands = false
      b.z = 0
      b.vz = 0
      b.pos = { x: sx, y: sy }
      const d = Math.hypot(tx - sx, -20 - sy)
      b.vel = { x: ((tx - sx) / d) * sp, y: ((-20 - sy) / d) * sp }
      b.lastTouchTeam = gk.team
      b.lastTouchId = s.players.find((p) => p.team === gk.team && p.role !== 'GK')!.id
      b.isShot = false
      sim.drainEvents()
      let out = false
      for (let i = 0; i < 180 && b.ownerId !== gk.id && !out; i++) {
        sim.step()
        out = sim.drainEvents().some((e) => e.type === 'BallOut')
      }
      expect(out).toBe(false)
      expect(b.ownerId).toBe(gk.id)
    }
  })

  it("the computer's pass played behind him is less accurate than one in front of him", () => {
    const { sim, s } = open(1)
    const passer = sim.player(2)
    const receiver = sim.player(3)
    passer.pos = { x: 0, y: 0 }
    s.ball.ownerId = passer.id
    s.ball.pos = { x: 0, y: 0 }
    receiver.pos = { x: 0, y: 10 }
    s.controlledId = 1
    const spread = (facing: number) => {
      passer.facing = facing
      let sum = 0
      for (let k = 0; k < 200; k++) {
        const v = planPass(s, passer, { x: 0, y: 1 }, false, new SeededRandom(k), receiver).velocity
        sum += Math.atan2(v.x, v.y) ** 2
      }
      return Math.sqrt(sum / 200)
    }
    const front = spread(Math.PI / 2)
    const behind = spread(-Math.PI / 2)
    expect(behind).toBeGreaterThan(front * 3)
  })
})
