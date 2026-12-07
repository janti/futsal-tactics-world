import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { laneOpenness } from '../../src/physics/PassingPhysics'
import { openRunSpot } from '../../src/ai/team/attacking'

/** The human player (id 1) with the ball, a teammate (4) 9 m up the court, his marker (6) beside him. */
function markedPass(seed: number, marker: { x: number; back: number }) {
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
  sim.player(1).pos = { x: 0, y: -dir }
  sim.player(1).facing = Math.atan2(dir, 0)
  sim.player(4).pos = { x: 0, y: dir * 8 }
  sim.player(6).pos = { x: marker.x, y: dir * (8 - marker.back) }
  s.ball.ownerId = 1
  s.ball.mode = 'controlled'
  s.ball.pos = { x: 0, y: -dir * 0.6 }
  s.possessionTeam = 0
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
  sim.step([{ type: 'Pass', dir: { x: 0, y: dir }, through: false }])
  const duel = s.ball.duel
  let winner: number | null = null
  for (let i = 0; i < 180 && winner === null; i++) {
    sim.step()
    if (s.ball.ownerId !== null) winner = sim.player(s.ball.ownerId).team
  }
  return { duel, winner }
}

describe("the human player's pass to a marked man", () => {
  it('marker 1-2 m in front of him: the receiver beats him to it about three times in ten', () => {
    let won = 0
    const n = 200
    for (let k = 0; k < n; k++) {
      const r = markedPass(k + 1, { x: ((k % 5) - 2) * 0.25, back: 1 + (k % 8) * 0.1 })
      expect(r.duel).not.toBeNull()
      if (r.winner === 0) won++
    }
    expect(won / n).toBeGreaterThan(0.2)
    expect(won / n).toBeLessThan(0.4)
  }, 60000)

  it('marker further away or behind the receiver: nothing is decided beforehand', () => {
    expect(markedPass(1, { x: 0, back: 3.2 }).duel).toBeNull()
    const behind = markedPass(1, { x: 0, back: -1.3 })
    expect(behind.duel).toBeNull()
    expect(behind.winner).toBe(0)
  })
})

describe('runs up the court', () => {
  it('end where the runner can be found, not behind a defender', () => {
    const sim = new MatchSimulation({
      seed: 2,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    const dir = s.teams[0].attackDir
    for (const p of s.players) if (p.role !== 'GK') p.pos = { x: p.team === 1 ? 9 : -9, y: -dir * 15 }
    s.ball.pos = { x: 0, y: dir * 8 }
    const runner = s.players[2]!
    runner.pos = { x: -5, y: dir * 11 }
    const target = { x: -5, y: dir * 14 }
    s.players[6]!.pos = { x: -3.4, y: dir * 12.1 } // right in the way from the ball
    expect(laneOpenness(s, 0, s.ball.pos, target)).toBeLessThan(0.7)
    expect(laneOpenness(s, 0, s.ball.pos, openRunSpot(s, runner, target))).toBeGreaterThan(1)
  })

  it('in play hardly anybody up there stands still behind a defender; one man of the 3-1 stays back', () => {
    let near = 0
    let hiding = 0
    let attacks = 0
    let held = 0
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
      })
      const s = sim.state
      const dir = () => s.teams[0].attackDir
      for (let i = 0; i < 60 * 300; i++) {
        sim.step()
        const o = s.ball.ownerId === null ? null : s.players[s.ball.ownerId]!
        if (i % 12 || !o || o.team !== 0 || o.role === 'GK' || s.phase !== 'play') continue
        if (o.pos.y * dir() < 5) continue
        const mates = s.players.filter((p) => p.team === 0 && p.role !== 'GK' && p !== o)
        attacks++
        // (One man at least 4 m behind the ball. Was: behind y 3 whatever the ball's height — the user,
        // 2026-12-07, wants the base up with the ball in their half.)
        if (Math.min(...mates.map((p) => p.pos.y * dir())) < o.pos.y * dir() - 4) held++
        for (const p of mates) {
          if (p.pos.y * dir() < 8) continue
          near++
          if (laneOpenness(s, 0, s.ball.pos, p.pos) < 0.7 && Math.hypot(p.vel.x, p.vel.y) < 1) hiding++
        }
      }
    }
    expect(attacks).toBeGreaterThan(50)
    expect(hiding / near).toBeLessThan(0.1) // (was 0.15)
    expect(held / attacks).toBeGreaterThan(0.8)
  }, 60000)
})
