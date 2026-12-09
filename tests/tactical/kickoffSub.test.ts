import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

describe('a substitution before our kick-off', () => {
  it('the pivot changed before the kick-off: the shape is the normal one, nobody side by side at the ball', () => {
    let tested = 0
    for (let seed = 1; tested < 3 && seed < 20; seed++) {
      const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
      const s = sim.state
      if (s.restart?.team !== 0) continue
      tested++
      // (As after a goal against us: the kick-off is ours and the pivot goes off.)
      const pivot = s.players.find((p) => p.team === 0 && p.role === 'PIVOT')!
      const sub = s.bench[0].find((b) => b.profile.position !== 'GK')!
      sim.step([{ type: 'Substitute', team: 0, outId: pivot.id, inProfileId: sub.profile.id }])
      for (let i = 0; i < 60 * 25 && s.phase === 'restart'; i++) sim.step()
      // Taken (with the shape set): the pivot took it, every team-mate apart.
      const team = s.players.filter((p) => p.team === 0 && p.role !== 'GK')
      expect(s.ball.lastTouchId).toBe(pivot.id)
      for (const a of team)
        for (const b of team)
          if (a.id < b.id) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeGreaterThan(2)
    }
    expect(tested).toBe(3)
  })
})
