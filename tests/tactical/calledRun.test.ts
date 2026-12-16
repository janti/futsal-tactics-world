import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'

/** The human (id 1) on the ball just inside his own half, the shapes set; then the run is called. */
function callRun(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const carrier = sim.player(1)
  carrier.pos = { x: 2, y: -dir * 2 }
  carrier.facing = Math.atan2(dir, 0)
  s.ball.ownerId = 1
  s.ball.mode = 'controlled'
  s.ball.pos = { x: 2, y: -dir * 1.4 }
  s.possessionTeam = 0
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
  for (let i = 0; i < 40; i++) sim.step()
  if (s.ball.ownerId !== 1) return null
  sim.step([{ type: 'CallRun' }])
  const called = sim.drainEvents().find((e) => e.type === 'RunCalled')
  if (!called || called.type !== 'RunCalled') return { called: false, ran: 0, received: false }
  const runner = sim.player(called.playerId)
  const goalY = dir * COURT.halfLength
  const before = (goalY - runner.pos.y) * dir
  for (let i = 0; i < 30; i++) sim.step()
  // (Pressed off the ball meanwhile: nothing to judge.)
  if (s.ball.ownerId !== 1) return null
  const ran = before - (goalY - runner.pos.y) * dir
  // Played towards him: the pass is his (into his run).
  const to = { x: runner.pos.x - carrier.pos.x, y: runner.pos.y - carrier.pos.y }
  sim.step([{ type: 'Pass', dir: to, through: false }])
  const received = s.ball.intendedReceiverId === runner.id
  // (Control follows the ball to him.)
  const switched = s.controlledId === runner.id
  return { called: true, ran, received: received && switched }
}

describe('pass and run (give-and-go)', () => {
  it('the passer goes up the court after a pass with the run button', () => {
    let tried = 0
    let ok = 0
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
      const s = sim.state
      for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
      s.phase = 'play'
      s.restart = null
      const dir = s.teams[0].attackDir
      const passer = sim.player(1)
      passer.pos = { x: 2, y: -dir * 2 }
      s.ball.ownerId = 1
      s.ball.mode = 'controlled'
      s.ball.pos = { x: 2, y: -dir * 1.4 }
      s.possessionTeam = 0
      ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
      for (let i = 0; i < 20; i++) sim.step()
      if (s.ball.ownerId !== 1) continue
      // To the nearest outfield teammate.
      const mate = s.players
        .filter((t) => t.team === 0 && t.id !== 1 && t.role !== 'GK')
        .sort((a, b) => Math.hypot(a.pos.x - 2, a.pos.y) - Math.hypot(b.pos.x - 2, b.pos.y))[0]!
      const y0 = passer.pos.y * dir
      sim.step([
        { type: 'Pass', dir: { x: mate.pos.x - 2, y: mate.pos.y - passer.pos.y }, through: false, run: true },
      ])
      if (s.ball.ownerId === 1) continue
      tried++
      for (let i = 0; i < 60; i++) sim.step()
      if (passer.pos.y * dir - y0 > 3 && s.controlledId !== 1) ok++
    }
    expect(tried).toBeGreaterThanOrEqual(4)
    expect(ok).toBe(tried)
  })
})

describe('calling a teammate into a run', () => {
  it('the best-placed teammate goes in behind (2+ m in 0.5 s) and the next pass is his', () => {
    let tried = 0
    let ok = 0
    let targeted = 0
    for (let seed = 1; seed <= 10; seed++) {
      const r = callRun(seed)
      if (!r) continue
      tried++
      expect(r.called).toBe(true)
      if (r.ran > 2) ok++
      if (r.received) targeted++
    }
    expect(tried).toBeGreaterThanOrEqual(6)
    // (Measured 2026-12-09: 2.5-3 m in nine of ten, the tenth a pivot already high up, 1.1 m.)
    expect(ok).toBeGreaterThanOrEqual(tried - 1)
    expect(targeted).toBe(tried)
  })
})

describe('directed runs (X1.8)', () => {
  it('a run called with a direction goes that way: across or back, kept on the court', () => {
    let tried = 0
    let ok = 0
    for (let seed = 1; seed <= 6; seed++)
      for (const way of [-1, 1]) {
        const sim = new MatchSimulation({
          seed,
          home: TEAM_LIBRARY[0]!,
          away: TEAM_LIBRARY[1]!,
          humanTeam: 0,
        })
        const s = sim.state
        for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
        s.phase = 'play'
        s.restart = null
        const dir = s.teams[0].attackDir
        const carrier = sim.player(1)
        carrier.pos = { x: 2, y: -dir * 2 }
        s.ball.ownerId = 1
        s.ball.mode = 'controlled'
        s.ball.pos = { x: 2, y: -dir * 1.4 }
        s.possessionTeam = 0
        ;(sim as unknown as { setControlled(id: number): void }).setControlled(1)
        for (let i = 0; i < 20; i++) sim.step()
        if (s.ball.ownerId !== 1) continue
        sim.step([{ type: 'CallRun', dir: { x: way, y: 0 } }])
        const called = sim.drainEvents().find((e) => e.type === 'RunCalled')
        if (!called || called.type !== 'RunCalled') continue
        tried++
        const r = sim.player(called.playerId)
        const x0 = r.pos.x
        for (let i = 0; i < 45; i++) sim.step()
        expect(Math.abs(r.aiRunTarget.x)).toBeLessThan(COURT.halfWidth)
        // Across the court the way the stick pointed (1.5 s on; measured 2.4-4.7 m, the slower ones
        // turning round first).
        if ((r.pos.x - x0) * way > 2) ok++
      }
    expect(tried).toBeGreaterThanOrEqual(8)
    expect(ok).toBeGreaterThanOrEqual(tried - 2)
  })
})
