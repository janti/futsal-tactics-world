import { describe, expect, it } from 'vitest'
import {
  CAREER_LEAGUE,
  LEAGUE_ROUNDS,
  SQUAD_ROLES,
  clubSquad,
  createCareer,
  currentRound,
  humanFixture,
  isSeasonOver,
  leagueScorers,
  leagueStandings,
  playerOverall,
  recordHumanResult,
  sanitizeCareer,
  seasonLabel,
  simulateHumanRound,
  simulateRestOfSeason,
  startNextSeason,
} from '../../src/career/career'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { createInitialState } from '../../src/simulation/MatchSimulation'
import { shortName } from '../../src/tournament/tournament'
import { memorySaves } from '../../src/ui/careerSaves'
import { careerResultFromMatch } from '../../src/ui/careerStore'
import type { MatchResult } from '../../src/ui/store'

const team = (id: string) => TEAM_LIBRARY.find((t) => t.id === id)!

describe('career league (M9a)', () => {
  it('has 12 fictional Finnish clubs in the team library, below every national team', () => {
    expect(CAREER_LEAGUE).toHaveLength(12)
    expect(new Set(CAREER_LEAGUE).size).toBe(12)
    for (const id of CAREER_LEAGUE) {
      expect(team(id).category).toBe('club')
      expect(team(id).nation).toBe('FIN')
    }
    // The original four clubs keep their Quick Match indices.
    expect(TEAM_LIBRARY.slice(0, 4).map((t) => t.id)).toEqual(['KFU', 'HCF', 'TAM', 'ONS'])
  })

  it('generates the same squads from the same seed and keeps them in the career', () => {
    const a = createCareer({ humanClub: 'TAM', seed: 7 })
    const b = createCareer({ humanClub: 'TAM', seed: 7 })
    const c = createCareer({ humanClub: 'TAM', seed: 8 })
    expect(a).toEqual(b)
    expect(a.clubs.map((x) => x.squad.length)).toEqual(CAREER_LEAGUE.map(() => SQUAD_ROLES.length))
    expect(clubSquad(a, 'TAM').map((p) => p.position)).toEqual(SQUAD_ROLES)
    expect(clubSquad(a, 'TAM')).not.toEqual(clubSquad(c, 'TAM'))
    for (const p of clubSquad(a, 'KFU')) expect(playerOverall(p)).toBeGreaterThan(30)
  })

  it('schedules a double round robin: 22 rounds, each club once a round, each pair home and away', () => {
    const c = createCareer({ humanClub: 'KFU', seed: 3 })
    expect(c.fixtures).toHaveLength(LEAGUE_ROUNDS * 6)
    for (let r = 1; r <= LEAGUE_ROUNDS; r++) {
      const day = c.fixtures.filter((f) => f.order === r)
      expect(new Set(day.flatMap((f) => [f.home, f.away])).size).toBe(12)
    }
    const pairs = new Set(c.fixtures.map((f) => `${f.home}>${f.away}`))
    expect(pairs.size).toBe(132)
    for (const f of c.fixtures) expect(pairs.has(`${f.away}>${f.home}`)).toBe(true)
    for (const id of CAREER_LEAGUE) {
      const home = c.fixtures.filter((f) => f.home === id).length
      expect(home).toBe(11)
    }
  })

  it('plays a round: the user’s result, then the other five simulated', () => {
    const c = createCareer({ humanClub: 'ONS', seed: 11 })
    const f = humanFixture(c)!
    expect(currentRound(c)).toBe(1)
    // Not the current round: ignored.
    const later = c.fixtures.find((x) => x.order === 2 && (x.home === 'ONS' || x.away === 'ONS'))!
    expect(recordHumanResult(c, later.id, { home: 1, away: 0, goals: [], by: 'human' })).toBe(c)
    const next = recordHumanResult(c, f.id, { home: 2, away: 2, goals: [], by: 'human' })
    expect(next.fixtures.filter((x) => x.order === 1).every((x) => x.result)).toBe(true)
    expect(next.fixtures.find((x) => x.id === f.id)!.result!.by).toBe('human')
    expect(currentRound(next)).toBe(2)
    expect(simulateHumanRound(next)).toEqual(simulateHumanRound(next))
  })

  it('simulates a full season deterministically: a sane table and scorers from the clubs’ own players', () => {
    const c = simulateRestOfSeason(createCareer({ humanClub: 'HCF', seed: 21 }))
    expect(isSeasonOver(c)).toBe(true)
    expect(c).toEqual(simulateRestOfSeason(createCareer({ humanClub: 'HCF', seed: 21 })))
    const table = leagueStandings(c)
    expect(table).toHaveLength(12)
    let goals = 0
    for (const r of table) {
      expect(r.played).toBe(22)
      expect(r.points).toBe(r.won * 3 + r.drawn)
      goals += r.gf
    }
    // About 2-4 goals a side per match.
    expect(goals / 132).toBeGreaterThan(4)
    expect(goals / 132).toBeLessThan(8)
    for (let i = 1; i < table.length; i++) expect(table[i]!.points).toBeLessThanOrEqual(table[i - 1]!.points)
    const scorers = leagueScorers(c)
    expect(scorers.length).toBeGreaterThan(20)
    for (const s of scorers.slice(0, 20)) {
      const names = clubSquad(c, s.teamId).map((p) => shortName(p.firstName, p.lastName))
      expect(names).toContain(s.name)
    }
  })

  it('starts the next season with a record of the last, the same squads and new fixtures', () => {
    const c = simulateRestOfSeason(createCareer({ humanClub: 'KLH', seed: 5 }))
    const place = leagueStandings(c).findIndex((r) => r.teamId === 'KLH') + 1
    const n = startNextSeason(c)
    expect(n.season).toBe(c.season + 1)
    expect(seasonLabel(n.season)).toBe('2028-29')
    expect(n.history).toEqual([
      {
        season: 2027,
        champion: leagueStandings(c)[0]!.teamId,
        place,
        points: leagueStandings(c)[place - 1]!.points,
      },
    ])
    expect(n.clubs).toEqual(c.clubs)
    expect(currentRound(n)).toBe(1)
    expect(n.fixtures.every((f) => !f.result)).toBe(true)
    // Not before the season is over.
    const fresh = createCareer({ humanClub: 'KLH', seed: 5 })
    expect(startNextSeason(fresh)).toBe(fresh)
  })

  it('a saved career survives JSON; broken saves are dropped', () => {
    const c = simulateHumanRound(createCareer({ humanClub: 'JYP', seed: 9 }))
    expect(sanitizeCareer(JSON.parse(JSON.stringify(c)))).toEqual(c)
    expect(sanitizeCareer(null)).toBeNull()
    expect(sanitizeCareer({ ...c, version: 2 })).toBeNull()
    expect(sanitizeCareer({ ...c, humanClub: 'ESP-M' })).toBeNull()
    expect(sanitizeCareer({ ...c, clubs: c.clubs.slice(1) })).toBeNull()
    expect(sanitizeCareer({ ...c, fixtures: [{ ...c.fixtures[0], home: 'XXX' }] })).toBeNull()
  })

  it('keeps three save slots', async () => {
    const s = memorySaves()
    const c = createCareer({ humanClub: 'VWW', seed: 1 })
    expect(await s.list()).toEqual([null, null, null])
    await s.save(1, c)
    const list = await s.list()
    expect(list[0]).toBeNull()
    expect(list[1]).toMatchObject({ slot: 1, club: 'VWW', season: 2027, round: 1 })
    expect(await s.load(1)).toEqual(c)
    await s.remove(1)
    expect(await s.load(1)).toBeNull()
  })

  it('turns the user’s played match into the fixture result (his club is home on the court)', () => {
    const c = createCareer({ humanClub: 'TUH', seed: 4 })
    const f = c.fixtures.find((x) => x.order === 1 && (x.home === 'TUH' || x.away === 'TUH'))!
    const m = {
      score: [3, 1],
      goals: [
        { team: 0, minute: '1:00', scorer: 'A. Mine', assist: null, ownGoal: false },
        { team: 0, minute: '2:00', scorer: 'B. Mine', assist: 'A. Mine', ownGoal: false },
        { team: 1, minute: '3:00', scorer: null, assist: null, ownGoal: true },
        { team: 1, minute: '4:00', scorer: 'C. Opp', assist: null, ownGoal: false },
      ],
    } as unknown as MatchResult
    const r = careerResultFromMatch(c, f.id, m)!
    expect([r.home, r.away]).toEqual(f.home === 'TUH' ? [3, 1] : [1, 3])
    expect(r.goals.filter((g) => g.teamId === 'TUH')).toHaveLength(2)
  })
})

describe('career squads in a match', () => {
  it('a career match fields the clubs’ own players (starters and bench); other teams are unchanged', () => {
    const c = createCareer({ humanClub: 'LLF', seed: 2 })
    const base = { seed: 99, home: team('LLF'), away: team('ROA'), humanTeam: 0 as const }
    const plain = createInitialState(base)
    const career = createInitialState({ ...base, squads: [clubSquad(c, 'LLF')] })
    const squad = clubSquad(c, 'LLF')
    const home = career.players.filter((p) => p.team === 0)
    expect(home.map((p) => p.profile.lastName)).toEqual(squad.slice(0, 5).map((p) => p.lastName))
    expect(home.map((p) => p.profile.id)).toEqual(
      plain.players.filter((p) => p.team === 0).map((p) => p.profile.id),
    )
    expect(career.bench[0].map((b) => b.profile.lastName)).toEqual(squad.slice(5).map((p) => p.lastName))
    // The opponent's generated players are the same as without career squads.
    expect(career.players.filter((p) => p.team === 1).map((p) => p.profile)).toEqual(
      plain.players.filter((p) => p.team === 1).map((p) => p.profile),
    )
    expect(career.bench[1]).toEqual(plain.bench[1])
  })
})
