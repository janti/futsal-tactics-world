import { describe, expect, it } from 'vitest'
import { pivotNotYet } from '../../src/ai/team/rotationSupport'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/**
 * Pohjakasi (3-1, both forms): the ball goes round the back men for several passes before the ball into
 * the pivot (the user, 2026-12-22; BASE_CIRCULATION). Measured 12 x 5 min, 3-1 against 3-1: passes from
 * the pohjakasi's start to the pivot 1.6 -> 2.7 on average, four or more in 41 of 112 (was 23 of 130).
 */
describe('pohjakasi circulation before the pivot', () => {
  it('in a match the ball goes round longer before it reaches the pivot', () => {
    const before: number[] = []
    for (const seed of [201, 202, 203, 204]) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        tactics: [{ formation: '3-1' }, { formation: '3-1' }],
      })
      const s = sim.state
      let owner = -1
      for (let i = 0; i < 60 * 300; i++) {
        const counted = [s.rotationTeam[0].base, s.rotationTeam[1].base].map((b) =>
          b && !b.done ? b.passes : null,
        )
        sim.step()
        const o = s.ball.ownerId
        if (o === null || o === owner) continue
        owner = o
        const p = s.players[o]!
        const n = counted[p.team]
        if (p.role === 'PIVOT' && n !== null && n !== undefined && s.ball.lastTouchTeam === p.team)
          before.push(n)
      }
    }
    const mean = before.reduce((a, n) => a + n, 0) / before.length
    expect(before.length).toBeGreaterThan(10)
    expect(mean).toBeGreaterThanOrEqual(2.3)
    expect(before.filter((n) => n >= 4).length / before.length).toBeGreaterThanOrEqual(0.25)
  }, 60000)

  it('the human player on the ball may always play it into the pivot', () => {
    const sim = new MatchSimulation({
      seed: 1,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: 0,
      tactics: [{ formation: '3-1' }, {}],
    })
    const s = sim.state
    sim.step()
    const pivot = s.players.find((p) => p.team === 0 && p.role === 'PIVOT')!
    const fixo = s.players.find((p) => p.team === 0 && p.role === 'FIXO')!
    s.phase = 'play'
    s.possessionTeam = 0
    s.ball.ownerId = fixo.id
    s.rotationTeam[0].base = { since: s.time, passes: 1, lastOwner: fixo.id, done: false }
    fixo.pos = { x: 0, y: -s.teams[0].attackDir * 5 }
    s.controlledId = null
    expect(pivotNotYet(s, pivot)).toBe(true)
    s.rotationTeam[0].base.passes = 4
    expect(pivotNotYet(s, pivot)).toBe(false)
    s.rotationTeam[0].base.passes = 1
    s.controlledId = fixo.id
    expect(pivotNotYet(s, pivot)).toBe(false)
  })
})
