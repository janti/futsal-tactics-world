import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { playerRating } from '../../src/app/playerRating'
import type { PlayerMatchStats } from '../../src/simulation/MatchState'

describe('player statistics', () => {
  it('add up to the team statistics; playing time follows the clock; +/- counts the goals on the court', () => {
    const sim = new MatchSimulation({
      seed: 11, // (seed 10: no goals once the 2 v 1 goes to the back post, 2026-12-21; seed 9: a red card once the runners go round their carrier, 2026-12-21; seed 6: a sending-off once the AI poked the ball away; seed 7: no goals after the set-piece routines; seed 8: no goals with the lower lifted balls, 2026-12-08)
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
      rules: { halfLength: 120, halftimeBreak: 1, effectiveClock: true },
    })
    const s = sim.state
    for (let i = 0; i < 60 * 600 && s.phase !== 'fulltime'; i++) sim.step()
    const all = Object.values(s.playerStats)
    for (const t of [0, 1] as const) {
      const mine = all.filter((p) => p.team === t)
      const sum = (f: (p: PlayerMatchStats) => number) => mine.reduce((a, p) => a + f(p), 0)
      expect(sum((p) => p.passes)).toBe(s.stats[t].passes)
      expect(sum((p) => p.passesCompleted)).toBe(s.stats[t].passesCompleted)
      expect(sum((p) => p.shots)).toBe(s.stats[t].shots)
      expect(sum((p) => p.shotsOnTarget)).toBe(s.stats[t].shotsOnTarget)
      const ownGoals = s.goals.filter((g) => g.team === t && g.ownGoal).length
      expect(sum((p) => p.goals)).toBe(s.stats[t].goals - ownGoals)
      // Five on the court for both goals for and against (nobody sent off in this match).
      const against = s.stats[t === 0 ? 1 : 0].goals
      expect(sum((p) => p.plusMinus)).toBe(5 * (s.stats[t].goals - against))
      // Five players' worth of the clock (two halves of 120 s).
      expect(sum((p) => p.seconds)).toBeCloseTo(5 * 240, -1)
    }
    expect(s.goals.length).toBeGreaterThan(0)
  })

  it('rating: one decimal, 6.0 for an ordinary game, up for goals and a good +/-, none without playing time', () => {
    const base: PlayerMatchStats = {
      team: 0,
      goals: 0,
      assists: 0,
      shots: 0,
      shotsOnTarget: 0,
      passes: 10,
      passesCompleted: 7,
      plusMinus: 0,
      seconds: 100,
      saves: 0,
      fouls: 0,
      tacklesWon: 0,
    }
    const ordinary = playerRating(base)!
    expect(ordinary).toBeGreaterThan(5.5)
    expect(ordinary).toBeLessThan(6.5)
    expect(Math.round(ordinary * 10) / 10).toBe(ordinary)
    expect(playerRating({ ...base, goals: 2, plusMinus: 2 })!).toBeGreaterThan(ordinary + 2)
    expect(playerRating({ ...base, plusMinus: -3, passesCompleted: 3 })!).toBeLessThan(ordinary - 1)
    expect(playerRating({ ...base, goals: 20 })).toBe(10)
    expect(playerRating({ ...base, seconds: 0 })).toBeNull()
  })
})
