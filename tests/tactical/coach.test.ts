import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, TICK_RATE, TIMEOUT } from '../../src/simulation/SimulationConfig'
import type { Vec2 } from '../../src/core/math/vec2'
import { COACH, coachCommands } from '../../src/ai/team/coach'

type Restartable = { beginRestart(t: string, team: number, spot: Vec2): void }

const match = (humanTeam: 0 | null, seed = 3, halfLength = 300) =>
  new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam,
    rules: { halfLength, halftimeBreak: 1, effectiveClock: true },
  })

describe('AI coach', () => {
  it('the computer changes tired players (a team without a coach does not)', () => {
    const sim = match(null)
    const s = sim.state
    s.coach[0].off = true
    const subs = [0, 0]
    for (let i = 0; i < TICK_RATE * 300 && s.half === 1; i++) {
      sim.step()
      for (const e of sim.drainEvents()) if (e.type === 'Substitution') subs[e.team]!++
    }
    expect(subs[1]).toBeGreaterThan(0)
    expect(subs[0]).toBe(0)
  }, 60000)

  it('never a command for the human team', () => {
    const s = match(0).state
    s.half = 2
    s.score = [0, 1]
    s.clock = 10
    for (const p of s.players) p.shift = 0.1
    expect(coachCommands(s).some((c) => 'team' in c && c.team === 0)).toBe(false)
  })

  it('behind in the last minutes: a time-out at its own restart, ended early by the coach', () => {
    const sim = match(0)
    const s = sim.state
    for (let i = 0; i < 60 * 30 && s.phase !== 'play'; i++) sim.step()
    s.half = 2
    s.score = [1, 0]
    s.clock = (s.rules.halfLength * (COACH.timeOutBehindMinutes - 1)) / 20
    sim.step()
    expect(s.timeouts.requested[1]).toBe(true)
    ;(sim as unknown as Restartable).beginRestart('kickIn', 1, { x: COURT.halfWidth, y: 4 })
    let started = -1
    let ended = -1
    for (let i = 0; i < TICK_RATE * 70 && ended < 0; i++) {
      sim.step()
      for (const e of sim.drainEvents()) if (e.type === 'TimeOutStarted' && e.team === 1) started = i
      if (started >= 0 && !s.timeouts.active) ended = i
    }
    expect(started).toBeGreaterThanOrEqual(0)
    expect((ended - started) / TICK_RATE).toBeLessThan(TIMEOUT.seconds)
    expect((ended - started) / TICK_RATE).toBeGreaterThan(COACH.timeOutSeconds - 1)
  })

  it('late in the second half: behind, the high press; ahead, the low block; back to its own otherwise', () => {
    const s = match(0).state
    const base = s.teams[1].tactics.pressing
    s.half = 2
    s.clock = (s.rules.halfLength * (COACH.protectMinutes - 1)) / 20
    s.score = [1, 0]
    expect(coachCommands(s)).toContainEqual({ type: 'SetTactics', team: 1, tactics: { pressing: 'high' } })
    s.score = [0, 1]
    expect(coachCommands(s)).toContainEqual({ type: 'SetTactics', team: 1, tactics: { pressing: 'low' } })
    s.teams[1].tactics.pressing = 'low'
    s.score = [1, 1]
    const back = coachCommands(s).find((c) => c.type === 'SetTactics')
    expect(back).toEqual(
      base === 'low' ? undefined : { type: 'SetTactics', team: 1, tactics: { pressing: base } },
    )
  })
})
