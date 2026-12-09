import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { pivotAnchor } from '../../src/ai/team/attacking'
import { createInitialState } from '../../src/simulation/MatchSimulation'

describe('the pivot with the ball out on a wing', () => {
  it('shows down the ball side (two phases in three) and otherwise just to that side of the middle', () => {
    const s = createInitialState({ seed: 1, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
    s.phase = 'play'
    const pivot = s.players.find((p) => p.team === 0 && p.role === 'PIVOT')!
    for (const side of [1, -1]) {
      // (A team-mate holding it out on the wing.)
      const ala = s.players.find((p) => p.team === 0 && p.role === 'ALA_L')!
      ala.pos = { x: side * 7, y: -s.teams[0].attackDir * 6 }
      s.ball.pos = { ...ala.pos }
      s.ball.ownerId = ala.id
      const xs: number[] = []
      // One spot per phase of his rhythm (4.5 s each).
      for (let k = 0; k < 3; k++) {
        s.tick = k * 270
        xs.push(pivotAnchor(s, pivot, { x: 0, y: 5 }).x * side)
      }
      // (Before: one phase in the middle and one out on the far side.)
      expect(xs.filter((x) => x > 5).length).toBe(2)
      expect(Math.min(...xs)).toBeGreaterThan(1.5)
    }
  })
})
