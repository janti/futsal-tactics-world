import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, TICK_RATE, TIMEOUT } from '../../src/simulation/SimulationConfig'
import type { Vec2 } from '../../src/core/math/vec2'
import { quickSubOffer } from '../../src/app/quickSubs'

type Restartable = { beginRestart(t: string, team: number, spot: Vec2): void }

function liveMatch() {
  const sim = new MatchSimulation({
    seed: 3,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
  })
  // (Both teams' time-outs and substitutions by hand here: no computer coach.)
  for (const c of sim.state.coach) c.off = true
  for (let i = 0; i < 60 * 30 && sim.state.phase !== 'play'; i++) sim.step()
  expect(sim.state.phase).toBe('play')
  return sim
}
const kickIn = (sim: MatchSimulation, team: number) =>
  (sim as unknown as Restartable).beginRestart('kickIn', team, { x: COURT.halfWidth, y: -4 })

describe('time-outs (Law 7)', () => {
  it('asked for in open play, granted only at the own restart: everything stands still, then the shift comes back', () => {
    const sim = liveMatch()
    const s = sim.state
    sim.step([{ type: 'TimeOut', team: 0 }])
    expect(s.timeouts.requested[0]).toBe(true)
    expect(s.timeouts.active).toBeNull()
    // Not at the opponents' restart.
    kickIn(sim, 1)
    sim.step()
    expect(s.timeouts.active).toBeNull()
    // At the own one.
    kickIn(sim, 0)
    for (const p of s.players) p.shift = 0.3
    sim.step()
    expect(s.timeouts.active?.team).toBe(0)
    expect(s.timeouts.used[0]).toBe(1)
    const clock = s.clock
    const pos = s.players.map((p) => ({ ...p.pos }))
    for (let i = 0; i < TICK_RATE * (TIMEOUT.seconds - 1); i++) sim.step()
    expect(s.timeouts.active).not.toBeNull()
    expect(s.clock).toBe(clock)
    s.players.forEach((p, i) => expect(p.pos).toEqual(pos[i]))
    for (let i = 0; i < TICK_RATE * 2; i++) sim.step()
    expect(s.timeouts.active).toBeNull()
    for (const p of s.players) expect(p.shift).toBeGreaterThanOrEqual(0.3 + TIMEOUT.shiftRest - 0.02)
    // One per half.
    sim.step([{ type: 'TimeOut', team: 0 }])
    expect(s.timeouts.requested[0]).toBe(false)
  })

  it('the caller may end it early; both teams change players meanwhile, done at once', () => {
    const sim = liveMatch()
    const s = sim.state
    sim.step([{ type: 'TimeOut', team: 0 }])
    kickIn(sim, 0)
    sim.step()
    expect(s.timeouts.active).not.toBeNull()
    for (const t of [0, 1] as const) expect(quickSubOffer(s, t)!.line).toHaveLength(4)
    const offer = quickSubOffer(s, 1)!
    sim.step(offer.line.map((o) => ({ type: 'Substitute' as const, team: 1 as const, ...o })))
    sim.step([{ type: 'EndTimeOut', team: 1 }]) // (only the caller can end it)
    expect(s.timeouts.active).not.toBeNull()
    sim.step([{ type: 'EndTimeOut', team: 0 }])
    expect(s.timeouts.active).toBeNull()
    const inIds = new Set(offer.line.map((o) => o.inProfileId))
    expect(s.players.filter((p) => inIds.has(p.profile.id))).toHaveLength(4)
  })

  it('a request can be withdrawn; the count starts again in the second half', () => {
    const sim = liveMatch()
    const s = sim.state
    sim.step([{ type: 'TimeOut', team: 0 }])
    sim.step([{ type: 'TimeOut', team: 0, cancel: true }])
    kickIn(sim, 0)
    sim.step()
    expect(s.timeouts.active).toBeNull()
    s.timeouts.used = [1, 1]
    ;(sim as unknown as { startSecondHalf(): void }).startSecondHalf()
    expect(s.timeouts.used).toEqual([0, 0])
  })
})
