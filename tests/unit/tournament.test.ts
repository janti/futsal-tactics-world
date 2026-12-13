import { describe, expect, it } from 'vitest'
import {
  FORMATS,
  eligibleTeams,
  minGroupSize,
  qualifierCount,
  COMPETITION_IDS,
} from '../../src/tournament/formats'
import {
  advance,
  bestPlayer,
  bracketSeeds,
  createTournament,
  drawGroups,
  fillRandom,
  firstKnockoutPairs,
  fixtureWinner,
  groupTable,
  humanEliminated,
  isFinished,
  nextFixture,
  podium,
  roundRobin,
  sanitizeTournament,
  setResult,
  settleHumanDraw,
  shootout,
  simulateFixture,
  simulateRound,
  simulateUntilHuman,
  topScorers,
  validateGroups,
  type Fixture,
  type FixtureResult,
  type Tournament,
} from '../../src/tournament/tournament'
import { parsePresets } from '../../src/tournament/localTournaments'
import { fixtureResultFromMatch } from '../../src/ui/tournamentStore'
import { SeededRandom } from '../../src/core/random/SeededRandom'
import type { MatchResult } from '../../src/ui/store'
import example from '../../src/data/local/tournaments.example.json'

const ids = (c: keyof typeof FORMATS) => eligibleTeams(FORMATS[c]).map((t) => t.id)

function res(home: number, away: number, goals: FixtureResult['goals'] = []): FixtureResult {
  return { home, away, goals, by: 'sim' }
}

/** Play a group fixture between two teams with a given score (from the home team's side as named). */
function play(t: Tournament, a: string, b: string, ga: number, gb: number): Tournament {
  const f = t.fixtures.find(
    (x) => x.stage === 'group' && ((x.home === a && x.away === b) || (x.home === b && x.away === a)),
  )!
  return setResult(t, f.id, f.home === a ? res(ga, gb) : res(gb, ga))
}

describe('tournament formats', () => {
  it('every competition has enough eligible teams, a power-of-two knockout and sane groups', () => {
    for (const c of COMPETITION_IDS) {
      const f = FORMATS[c]
      expect(eligibleTeams(f).length).toBeGreaterThanOrEqual(f.groups * f.groupSize)
      const q = qualifierCount(f)
      expect(q & (q - 1)).toBe(0)
      expect(minGroupSize(f)).toBeLessThanOrEqual(f.groupSize)
    }
    expect(ids('euro-men').every((id) => id.endsWith('-M'))).toBe(true)
    expect(ids('euro-women')).not.toContain('BRA-W')
  })
})

describe('random draw', () => {
  it('fills the groups from pots by ranking, the human always in, deterministic by seed', () => {
    const f = FORMATS['world-men']
    const eligible = ids('world-men')
    const human = eligible[eligible.length - 1]!
    const g = drawGroups(f, eligible, human, 7)
    expect(g).toHaveLength(6)
    expect(g.every((x) => x.length === 4)).toBe(true)
    expect(new Set(g.flat()).size).toBe(24)
    expect(g.flat()).toContain(human)
    // One top-6 team (pot 1) in each group.
    const pot1 = eligible.slice(0, 6)
    expect(g.every((x) => x.filter((id) => pot1.includes(id)).length === 1)).toBe(true)
    expect(drawGroups(f, eligible, human, 7)).toEqual(g)
    expect(drawGroups(f, eligible, human, 8)).not.toEqual(g)
    const random = drawGroups(f, eligible, eligible[0]!, 3, 'random')
    expect(new Set(random.flat()).size).toBe(24)
  })

  it('fills free places with random teams and validates edited groups', () => {
    const f = FORMATS['euro-women']
    const eligible = ids('euro-women')
    const human = 'FIN-W'
    const filled = fillRandom(f, [[human], []], eligible, 1)
    expect(filled.map((x) => x.length)).toEqual([4, 4])
    expect(new Set(filled.flat()).size).toBe(8)
    expect(validateGroups(f, filled, human)).toBeNull()
    expect(validateGroups(f, [[human, 'ESP-W'], ['POR-W']], human)).toBe('groupTooSmall')
    expect(
      validateGroups(
        f,
        [
          [human, 'ESP-W'],
          ['ESP-W', 'POR-W'],
        ],
        human,
      ),
    ).toBe('duplicate')
    expect(
      validateGroups(
        f,
        [
          ['ESP-W', 'ITA-W'],
          ['POR-W', 'UKR-W'],
        ],
        human,
      ),
    ).toBe('noHuman')
    expect(
      validateGroups(
        f,
        [
          [human, 'ESP-M'],
          ['POR-W', 'UKR-W'],
        ],
        human,
      ),
    ).toBe('unknownTeam')
    expect(validateGroups(f, [[human, 'ESP-W', 'ITA-W']], human)).toBe('groupCount')
    // World Cup with best thirds: a group needs a third team.
    expect(minGroupSize(FORMATS['world-men'])).toBe(3)
  })
})

describe('fixtures and tables', () => {
  it('round robin: every pair once, each team once per matchday', () => {
    for (const n of [3, 4, 5, 6]) {
      const teams = Array.from({ length: n }, (_, i) => `T${i}`)
      const days = roundRobin(teams)
      const pairs = days.flat().map(([a, b]) => [a, b].sort().join('-'))
      expect(new Set(pairs).size).toBe((n * (n - 1)) / 2)
      for (const d of days) expect(new Set(d.flat()).size).toBe(d.length * 2)
    }
  })

  const groupOf4 = () =>
    createTournament({
      competition: 'euro-women',
      groups: [
        ['ESP-W', 'POR-W', 'ITA-W', 'UKR-W'],
        ['HUN-W', 'NED-W', 'POL-W', 'FIN-W'],
      ],
      humanTeam: 'FIN-W',
      seed: 1,
    })

  it('points, goal difference and goals order the table', () => {
    let t = groupOf4()
    t = play(t, 'ESP-W', 'POR-W', 3, 0)
    t = play(t, 'ITA-W', 'UKR-W', 1, 1)
    t = play(t, 'ESP-W', 'ITA-W', 2, 2)
    t = play(t, 'POR-W', 'UKR-W', 4, 1)
    const table = groupTable(t, 0)
    expect(table.map((r) => r.teamId)).toEqual(['ESP-W', 'POR-W', 'ITA-W', 'UKR-W'])
    expect(table[0]).toMatchObject({ played: 2, won: 1, drawn: 1, points: 4, gf: 5, ga: 2 })
    expect(table[3]).toMatchObject({ points: 1, gf: 2, ga: 5 })
  })

  it('head-to-head decides between teams level on points before the overall goal difference', () => {
    let t = groupOf4()
    // ITA beats ESP; both win their other two, ESP by far more goals.
    t = play(t, 'ITA-W', 'ESP-W', 1, 0)
    t = play(t, 'ESP-W', 'POR-W', 9, 0)
    t = play(t, 'ESP-W', 'UKR-W', 9, 0)
    t = play(t, 'ITA-W', 'POR-W', 1, 0)
    t = play(t, 'ITA-W', 'UKR-W', 0, 1)
    t = play(t, 'POR-W', 'UKR-W', 2, 0)
    // ITA 6, ESP 6, POR 3, UKR 3: ITA first by head-to-head; POR over UKR the same way.
    const order = groupTable(t, 0).map((r) => r.teamId)
    expect(order).toEqual(['ITA-W', 'ESP-W', 'POR-W', 'UKR-W'])
  })

  it('three level teams: the mini table, then again for the two still level, then overall', () => {
    let t = groupOf4()
    // ESP, POR, ITA beat each other in a circle (all 3 points among them), each beats UKR.
    t = play(t, 'ESP-W', 'POR-W', 2, 1)
    t = play(t, 'POR-W', 'ITA-W', 3, 1)
    t = play(t, 'ITA-W', 'ESP-W', 2, 1)
    t = play(t, 'ESP-W', 'UKR-W', 5, 0)
    t = play(t, 'POR-W', 'UKR-W', 1, 0)
    t = play(t, 'ITA-W', 'UKR-W', 2, 0)
    // Mini table: POR +1 (4 goals), ESP 0 (3), ITA -1 (3). Order POR, ESP, ITA.
    expect(groupTable(t, 0).map((r) => r.teamId)).toEqual(['POR-W', 'ESP-W', 'ITA-W', 'UKR-W'])
  })
})

describe('knockout bracket', () => {
  it('bracket seeds keep 1 and 2 apart', () => {
    expect(bracketSeeds(4)).toEqual([1, 4, 2, 3])
    expect(bracketSeeds(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6])
  })

  it('a whole Euro: quarter-finals with no group rematches, semi-finals, third place, final', () => {
    const eligible = ids('euro-men')
    const t0 = createTournament({
      competition: 'euro-men',
      groups: drawGroups(FORMATS['euro-men'], eligible, 'FIN-M', 11),
      humanTeam: 'FIN-M',
      seed: 11,
    })
    let t = simulateUntilHuman(t0, true)
    expect(isFinished(t)).toBe(true)
    const qf = t.fixtures.filter((f) => f.stage === 'qf')
    expect(qf).toHaveLength(4)
    const groupOf = (id: string) => t.groups.findIndex((g) => g.includes(id))
    expect(qf.every((f) => groupOf(f.home) !== groupOf(f.away))).toBe(true)
    // Each group's top two are in the quarter-finals.
    const through = new Set(qf.flatMap((f) => [f.home, f.away]))
    for (let g = 0; g < 4; g++)
      for (const r of groupTable(t, g).slice(0, 2)) expect(through.has(r.teamId)).toBe(true)
    expect(t.fixtures.filter((f) => f.stage === 'sf')).toHaveLength(2)
    expect(t.fixtures.filter((f) => f.stage === 'third')).toHaveLength(1)
    // Every knockout match has a winner; the final's winner is the champion.
    for (const f of t.fixtures.filter((x) => x.stage !== 'group')) expect(fixtureWinner(f)).not.toBeNull()
    const p = podium(t)!
    expect(p.champion).toBe(fixtureWinner(t.fixtures.find((f) => f.stage === 'final')!))
    expect(p.third).toHaveLength(1)
    // Deterministic from the seed.
    t = simulateUntilHuman(t0, true)
    expect(podium(t)).toEqual(p)
    const scorers = topScorers(t)
    expect(scorers.length).toBeGreaterThan(5)
    expect(scorers[0]!.goals).toBeGreaterThanOrEqual(scorers[1]!.goals)
    const goals = t.fixtures.reduce((s, f) => s + f.result!.home + f.result!.away, 0)
    expect(scorers.reduce((s, r) => s + r.goals, 0)).toBe(goals)
    expect(bestPlayer(t)).not.toBeNull()
  })

  it('World Cup: six groups, the four best thirds make a round of 16', () => {
    const eligible = ids('world-men')
    const t = simulateUntilHuman(
      createTournament({
        competition: 'world-men',
        groups: drawGroups(FORMATS['world-men'], eligible, 'ESP-M', 5),
        humanTeam: 'ESP-M',
        seed: 5,
      }),
      true,
    )
    const r16 = t.fixtures.filter((f) => f.stage === 'r16')
    expect(r16).toHaveLength(8)
    const thirds = t.groups.map((_, g) => groupTable(t, g)[2]!.teamId)
    expect(r16.flatMap((f) => [f.home, f.away]).filter((id) => thirds.includes(id))).toHaveLength(4)
    expect(isFinished(t)).toBe(true)
  })

  it('first knockout pairs: winners meet runners-up of another group', () => {
    let t = createTournament({
      competition: 'euro-women',
      groups: [
        ['ESP-W', 'POR-W', 'ITA-W', 'UKR-W'],
        ['HUN-W', 'NED-W', 'POL-W', 'FIN-W'],
      ],
      humanTeam: 'FIN-W',
      seed: 2,
    })
    for (const f of t.fixtures) {
      const strong = (id: string) => ['ESP-W', 'POR-W', 'HUN-W', 'NED-W'].indexOf(id)
      const h = strong(f.home)
      const a = strong(f.away)
      // Lower index wins (ESP over POR, HUN over NED); the rest lose to them and draw among themselves.
      const score: [number, number] = h >= 0 && (a < 0 || h < a) ? [2, 0] : a >= 0 ? [0, 2] : [1, 1]
      t = setResult(t, f.id, res(...score))
    }
    const pairs = firstKnockoutPairs(t)
    expect(pairs).toHaveLength(2)
    expect(pairs.map((p) => p.slice().sort().join())).toEqual(
      expect.arrayContaining([['ESP-W', 'NED-W'].sort().join(), ['HUN-W', 'POR-W'].sort().join()]),
    )
    expect(t.fixtures.filter((f) => f.stage === 'sf')).toHaveLength(2)
  })

  it('a knockout draw goes to a shoot-out; the human is out after losing', () => {
    const rng = new SeededRandom(3)
    for (let i = 0; i < 50; i++) {
      const [a, b] = shootout(rng, 75, 75)
      expect(a).not.toBe(b)
    }
    const t = createTournament({
      competition: 'euro-women',
      groups: [
        ['ESP-W', 'POR-W'],
        ['FIN-W', 'NED-W'],
      ],
      humanTeam: 'FIN-W',
      seed: 4,
    })
    const sf: Fixture = { id: 'sf-0', stage: 'sf', order: 0, home: 'FIN-W', away: 'ESP-W' }
    const settled = settleHumanDraw(t, sf, { ...res(2, 2), by: 'human' })
    expect(settled.penalties).toBeDefined()
    expect(fixtureWinner({ ...sf, result: settled })).not.toBeNull()
    // Simulated knockout draws always end with a winner too.
    for (let s = 0; s < 30; s++)
      expect(fixtureWinner({ ...sf, result: simulateFixture({ ...t, seed: s }, sf) })).not.toBeNull()

    let cur = t
    for (const f of t.fixtures)
      cur = setResult(
        cur,
        f.id,
        f.home === 'FIN-W' || f.away === 'FIN-W'
          ? res(f.home === 'FIN-W' ? 0 : 3, f.home === 'FIN-W' ? 3 : 0)
          : res(1, 0),
      )
    // FIN lost its only group match: second in a group of two still goes through; then loses the semi.
    expect(humanEliminated(cur)).toBe(false)
    const semi = nextFixture(advance(cur))!
    cur = setResult(cur, semi.id, semi.home === 'FIN-W' ? res(0, 1) : res(1, 0))
    // Beaten in the semi-final: still the third-place match to play.
    const other = cur.fixtures.find((f) => f.stage === 'sf' && !f.result)!
    cur = setResult(cur, other.id, res(2, 1))
    expect(humanEliminated(cur)).toBe(false)
    expect(cur.fixtures.find((f) => f.stage === 'third')).toBeDefined()
    const third = cur.fixtures.find((f) => f.stage === 'third')!
    cur = setResult(cur, third.id, third.home === 'FIN-W' ? res(0, 1) : res(1, 0))
    expect(humanEliminated(cur)).toBe(true)
    cur = simulateRound(cur)
    expect(isFinished(cur)).toBe(true)
  })
})

describe('human matches, saves and local draws', () => {
  it('a human match maps onto the fixture (the human is always the home side on the court)', () => {
    const t = createTournament({
      competition: 'euro-women',
      groups: [
        ['ESP-W', 'FIN-W'],
        ['POR-W', 'NED-W'],
      ],
      humanTeam: 'FIN-W',
      seed: 1,
    })
    const f = t.fixtures.find((x) => x.away === 'FIN-W' || x.home === 'FIN-W')!
    const m = {
      score: [3, 1],
      goals: [
        { team: 0, minute: '1:00', scorer: 'A. Human', assist: null, ownGoal: false },
        { team: 0, minute: '2:00', scorer: 'B. Human', assist: 'A. Human', ownGoal: false },
        { team: 1, minute: '3:00', scorer: 'X. Own', assist: null, ownGoal: true },
        { team: 1, minute: '4:00', scorer: 'C. Opp', assist: null, ownGoal: false },
      ],
    } as unknown as MatchResult
    const r = fixtureResultFromMatch(t, f.id, m)!
    const humanHome = f.home === 'FIN-W'
    expect([r.home, r.away]).toEqual(humanHome ? [3, 1] : [1, 3])
    expect(r.goals.filter((g) => g.teamId === 'FIN-W')).toHaveLength(2)
    expect(r.goals.find((g) => g.scorer === 'C. Opp')!.teamId).toBe('ESP-W')
    expect(r.goals).toHaveLength(3)
  })

  it('a saved tournament survives JSON; broken saves are dropped', () => {
    const t = simulateUntilHuman(
      createTournament({
        competition: 'world-women',
        groups: drawGroups(FORMATS['world-women'], ids('world-women'), 'FIN-W', 9),
        humanTeam: 'FIN-W',
        seed: 9,
      }),
    )
    expect(nextFixture(t)!.home === 'FIN-W' || nextFixture(t)!.away === 'FIN-W').toBe(true)
    expect(sanitizeTournament(JSON.parse(JSON.stringify(t)))).toEqual(t)
    expect(sanitizeTournament({ ...t, version: 2 })).toBeNull()
    expect(sanitizeTournament({ ...t, groups: [['NOPE-X']] })).toBeNull()
    expect(sanitizeTournament('x')).toBeNull()
  })

  it('local draws: the example parses; wrong group counts and foreign teams are left out', () => {
    const presets = parsePresets([example])
    expect(presets.map((p) => p.competition)).toEqual(['euro-women', 'world-women'])
    expect(presets[0]!.groups.flat()).toHaveLength(8)
    const odd = parsePresets([
      {
        tournaments: [
          { id: 'a', name: 'A', competition: 'euro-women', groups: [['FIN-W']] },
          { id: 'b', name: 'B', competition: 'euro-women', groups: [['FIN-W', 'ESP-M', 'FIN-W'], ['SWE-W']] },
          { id: 'c', name: 'C', competition: 'nope', groups: [] },
        ],
      },
    ])
    expect(odd).toHaveLength(1)
    expect(odd[0]!.groups).toEqual([['FIN-W'], ['SWE-W']])
  })
})
