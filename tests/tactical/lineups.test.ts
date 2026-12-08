import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, TIRED } from '../../src/simulation/SimulationConfig'
import type { Vec2 } from '../../src/core/math/vec2'
import { quickSubOffer } from '../../src/app/quickSubs'
import {
  defaultLineup,
  nextLine,
  pairPartners,
  placeInLineup,
  sanitizeLineup,
} from '../../src/ai/team/lineups'

type Restartable = { beginRestart(t: string, team: number, spot: Vec2): void }

function kickInMatch() {
  const sim = new MatchSimulation({ seed: 3, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  for (let i = 0; i < 60 * 6 && sim.state.phase !== 'play'; i++) sim.step()
  ;(sim as unknown as Restartable).beginRestart('kickIn', 0, { x: COURT.halfWidth, y: -4 })
  return sim
}

const outfield = (sim: MatchSimulation) => sim.state.players.filter((p) => p.team === 0 && p.role !== 'GK')

describe('line-ups and substitution pairs', () => {
  it('default line-up holds the stable profile ids; editing swaps; a broken save falls back', () => {
    const d = defaultLineup(0)
    expect(d.lines).toEqual([
      [1, 2, 3, 4],
      [11, 12, 13, 14],
      [15, 16, 17, 18],
    ])
    const sim = kickInMatch()
    expect(outfield(sim).map((p) => p.profile.id)).toEqual([1, 2, 3, 4])
    expect(sim.state.bench[0].filter((e) => e.profile.position !== 'GK').map((e) => e.profile.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18,
    ])
    const e = placeInLineup(d, 1, 0, 16)
    expect(e.lines[1]).toEqual([16, 12, 13, 14])
    expect(e.lines[2]).toEqual([15, 11, 17, 18])
    expect(sanitizeLineup(e)).toEqual(e)
    expect(sanitizeLineup({ count: 3, lines: [[1, 1, 3, 4], d.lines[1], d.lines[2]] })).toEqual({
      ...d,
      count: 3,
    })
    expect(sanitizeLineup(undefined)).toEqual(d)
  })

  it('pairs go round the lines in use; the next line follows the one on the court', () => {
    const d = defaultLineup(0)
    expect(pairPartners(d, 2)).toEqual([12])
    expect(pairPartners(d, 12)).toEqual([2])
    // A reserve hands over to line 1, then line 2.
    expect(pairPartners(d, 16)).toEqual([2, 12])
    const three = { ...d, count: 3 as const }
    expect(pairPartners(three, 12)).toEqual([16, 2])
    expect(nextLine(d, [1, 2, 3, 4])).toBe(1)
    expect(nextLine(d, [11, 12, 3, 14])).toBe(0)
    expect(nextLine(three, [11, 12, 13, 14])).toBe(2)
    expect(nextLine(d, [15, 16, 17, 18])).toBe(0)
  })

  it('a tired player is replaced by his pair; the line change brings the next line on column by column', () => {
    const sim = kickInMatch()
    // Pair the left ala (2) with bench player 14 (normally the pivot's pair).
    const lineup = placeInLineup(defaultLineup(0), 1, 1, 14)
    const [, ala] = outfield(sim)
    ala!.shift = TIRED.shift.red - 0.1
    const offer = quickSubOffer(sim.state, 0, [], lineup)!
    expect(offer.suggested).toEqual([{ outId: ala!.id, inProfileId: 14 }])
    // Without a line-up the freshest substitute of his position comes on.
    expect(quickSubOffer(sim.state, 0)!.suggested[0]!.inProfileId).not.toBe(14)
    const byOut = new Map(offer.line.map((o) => [o.outId, o.inProfileId]))
    expect(offer.line).toHaveLength(4)
    expect(outfield(sim).map((p) => byOut.get(p.id))).toEqual([11, 14, 13, 12])
  })

  it('after a pair change the line change brings on only the missing men of the next line', () => {
    const sim = kickInMatch()
    const lineup = defaultLineup(0)
    // Line 2's fixo (11) already came on for 1: line 2 still has one man on, line 1 three: line 2 is next.
    const [fixo] = outfield(sim)
    const e = sim.state.bench[0].find((b) => b.profile.id === 11)!
    const old = fixo!.profile
    fixo!.profile = e.profile
    e.profile = old
    const offer = quickSubOffer(sim.state, 0, [], lineup)!
    expect(offer.line.map((o) => o.inProfileId)).toEqual([12, 13, 14])
    expect(offer.line.some((o) => o.outId === fixo!.id)).toBe(false)
  })
})
