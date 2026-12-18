import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'
import { COACH, coachCommands } from '../../src/ai/team/coach'

const match = (humanTeam: 0 | null, seed = 3, halfLength = 300, autoSubs?: boolean) =>
  new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam,
    rules: { halfLength, halftimeBreak: 1, effectiveClock: true },
    ...(autoSubs === undefined ? {} : { coachTeam: { team: 0 as const, autoSubs } }),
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

  it('coach mode: the user coaches the home team; the assistant only substitutes, if asked to', () => {
    for (const autoSubs of [false, true]) {
      const s = match(null, 3, 300, autoSubs).state
      expect(s.coach[0]).toMatchObject({ subsOnly: true, off: !autoSubs })
      expect(s.coach[1].subsOnly).toBeUndefined()
      // Late, behind: the away coach changes its pressing, never the coached team's.
      s.half = 2
      s.clock = (s.rules.halfLength * (COACH.protectMinutes - 1)) / 20
      s.score = [0, 1]
      const cmds = coachCommands(s)
      expect(cmds.some((c) => c.type === 'SetTactics' && c.team === 0)).toBe(false)
      expect(cmds).toContainEqual({ type: 'SetTactics', team: 1, tactics: { pressing: 'low' } })
    }
  })

  it('coach mode with the assistant: he changes the tired home players', () => {
    const sim = match(null, 3, 300, true)
    const s = sim.state
    const pressing = s.teams[0].tactics.pressing
    const subs = [0, 0]
    for (let i = 0; i < TICK_RATE * 300 && s.half === 1; i++) {
      sim.step()
      for (const e of sim.drainEvents()) if (e.type === 'Substitution') subs[e.team]!++
    }
    expect(subs[0]).toBeGreaterThan(0)
    expect(s.teams[0].tactics.pressing).toBe(pressing)
  }, 60000)
})
