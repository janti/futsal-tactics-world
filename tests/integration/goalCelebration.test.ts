import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'
import type { TeamId } from '../../src/simulation/MatchState'

/** Open play with the ball rolling into the goal `team` attacks, last touched by its player 3 or 8. */
function goal(team: TeamId, goalCelebration: boolean, humanTeam: TeamId | null = 0) {
  const sim = new MatchSimulation({
    seed: 5,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam,
    control: { defensiveSwitch: 'nearest', passAssist: 'assisted', goalCelebration },
  })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[team].attackDir
  for (const p of s.players) if (p.role === 'GK' && p.team !== team) p.pos = { x: 8, y: dir * 15 }
  s.ball.ownerId = null
  s.ball.mode = 'free'
  s.ball.pos = { x: 0, y: dir * 19.5 }
  s.ball.vel = { x: 0, y: dir * 12 }
  s.ball.lastTouchId = team === 0 ? 3 : 8
  s.ball.lastTouchTeam = team
  s.ball.isShot = true
  for (let i = 0; i < 30 && s.phase === 'play'; i++) sim.step()
  expect(s.phase).toBe('goal')
  return { sim, s, dir }
}

describe('goal celebration', () => {
  it('the whole team, keeper included, gathers in the opponents’ half for 1-2 s and goes back to its own', () => {
    for (const team of [0, 1] as const) {
      const { sim, s, dir } = goal(team, true)
      let together = 0
      for (let i = 0; i < TICK_RATE * 10 && s.phase === 'goal'; i++) {
        sim.step()
        const mine = s.players.filter((p) => p.team === team)
        const c = s.celebration
        if (
          c &&
          mine.every((p) => p.pos.y * dir > 0 && Math.hypot(p.pos.x - c.spot.x, p.pos.y - c.spot.y) < 2.6)
        )
          together++
      }
      expect(together / TICK_RATE).toBeGreaterThan(1)
      expect(together / TICK_RATE).toBeLessThan(2.1)
      // Then the kick-off for the other team, everybody in his own half, the keeper by his goal.
      expect(s.restart?.type).toBe('kickoff')
      expect(s.restart?.team).toBe(team === 0 ? 1 : 0)
      for (let i = 0; i < TICK_RATE * 12 && !s.restart?.ready; i++) sim.step()
      expect(s.restart?.ready).toBe(true)
      expect(s.celebration).toBeNull()
      for (const p of s.players) {
        if (p.id !== s.restart!.takerId) expect(p.pos.y * s.teams[p.team].attackDir).toBeLessThan(0.1)
        if (p.role === 'GK') expect(Math.abs(p.pos.y)).toBeGreaterThan(14)
      }
    }
  })

  it('switched off: straight back to the kick-off as before, sooner', () => {
    const wait = (on: boolean) => {
      const { sim, s } = goal(0, on)
      if (!on) expect(s.celebration).toBeNull()
      let t = 0
      for (; t < TICK_RATE * 20 && !s.restart?.ready; t++) sim.step()
      expect(s.restart?.ready).toBe(true)
      return t / TICK_RATE
    }
    const off = wait(false)
    expect(off).toBeLessThan(7)
    expect(wait(true)).toBeGreaterThan(off + 1)
  })
})

describe('how wide a defender is', () => {
  /** The human player's pass goes past a computer defender standing `off` metres beside its line. */
  function cut(off: number): boolean {
    const sim = new MatchSimulation({
      seed: 2,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: 0,
    })
    const s = sim.state
    for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
    s.phase = 'play'
    s.restart = null
    const dir = s.teams[0].attackDir
    for (const p of s.players)
      if (p.role !== 'GK') p.pos = { x: p.team === 1 ? 9 : -9, y: -dir * (17 - p.id * 0.5) }
    const inner = sim as unknown as {
      setControlled(id: number): void
      kick(p: unknown, v: { x: number; y: number }, vz: number, spin: number, action: string): void
    }
    sim.player(1).pos = { x: 0, y: -dir }
    sim.player(4).pos = { x: 0, y: dir * 9 }
    s.ball.ownerId = 1
    s.ball.mode = 'controlled'
    s.ball.pos = { x: 0, y: -dir * 0.6 }
    s.possessionTeam = 0
    inner.setControlled(1)
    inner.kick(sim.player(1), { x: 0, y: dir * 10 }, 0, 0, 'pass')
    s.ball.intendedReceiverId = 4
    inner.setControlled(4)
    const o = sim.player(8)
    for (let i = 0; i < 70 && s.ball.lastTouchId === 1; i++) {
      o.pos = { x: off, y: dir * 4 }
      o.vel = { x: 0, y: 0 }
      sim.step()
    }
    return s.ball.lastTouchTeam === 1
  }

  it('a pass into his legs is cut, one past them is not', () => {
    expect(cut(0)).toBe(true)
    expect(cut(0.25)).toBe(true)
    expect(cut(0.5)).toBe(false)
    expect(cut(-0.5)).toBe(false)
  })
})
