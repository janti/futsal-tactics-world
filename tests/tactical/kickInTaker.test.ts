import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'
import type { Vec2 } from '../../src/core/math/vec2'

type Inner = { beginRestart(t: string, team: number, spot: Vec2): void; setControlled(id: number): void }

describe("the human's kick-in taker", () => {
  it('aiming with the direction keys on his way to the ball does not walk him onto the court', () => {
    for (const seed of [1, 2, 3]) {
      const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
      const s = sim.state
      for (let i = 0; i < 60 * 6 && s.phase !== 'play'; i++) sim.step()
      const inner = sim as unknown as Inner
      inner.beginRestart('kickIn', 0, { x: COURT.halfWidth, y: -4 })
      const r = s.restart!
      inner.setControlled(r.takerId)
      const taker = sim.player(r.takerId)
      let ready = -1
      let inField = 0
      let at = false
      for (let i = 0; i < 60 * 8 && (ready < 0 || i < ready + 60); i++) {
        // Held into the court and up it all the way: a quick ball to a teammate.
        sim.step([{ type: 'Move', dir: { x: -0.8, y: 0.6 }, sprint: false, sole: false }])
        if (s.restart?.ready && ready < 0) ready = i
        if (s.phase === 'play') break
        // (Once he has been at the line by the ball: on his way he may come from anywhere.)
        if (taker.pos.x >= COURT.halfWidth && Math.abs(taker.pos.y + 4) < 1) at = true
        if (at) inField = Math.max(inField, COURT.halfWidth - taker.pos.x)
      }
      expect(ready).toBeGreaterThanOrEqual(0)
      expect(inField).toBeLessThan(0.3)
      expect(s.restart!.aimDir.x).toBeLessThan(0)
    }
  })
})
