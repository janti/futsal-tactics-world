import { SeededRandom, deriveSeed } from '../core/random/SeededRandom'
import { BENCH_NUMBERS, BENCH_ROLES, STARTING_NUMBERS, STARTING_ROLES } from '../data/teams'
import { generatePlayer } from '../data/playerGenerator'
import type { PlayerAttributes, PlayerProfile, PlayerRole } from '../simulation/MatchState'
import {
  SIM_GOALS,
  SIM_QUALITY_DOUBLING,
  leagueTable,
  pickWeighted,
  poisson,
  shortName,
  teamById,
  topScorers,
  type Fixture,
  type FixtureResult,
  type ScorerRow,
  type SquadName,
  type StandingRow,
} from '../tournament/tournament'

/**
 * Career mode (M9a): the user manages one club of a fictional Finnish league of 12 clubs through league
 * seasons (a double round robin, 22 rounds). Pure data and functions, no DOM: every random choice comes
 * from the career's seed, so a saved career replays the same. Squads are generated once, at the start,
 * and kept in the save: the same players in played and simulated matches.
 */

/** The league's clubs (ids in `TEAM_LIBRARY`). */
export const CAREER_LEAGUE: readonly string[] = [
  'KFU',
  'HCF',
  'TAM',
  'ONS',
  'LLF',
  'TUH',
  'JYP',
  'VWW',
  'ROA',
  'JRS',
  'SEP',
  'KLH',
]
export const LEAGUE_ROUNDS = (CAREER_LEAGUE.length - 1) * 2
/** A squad: the match's starting five, then its bench (`MatchSetup.squads` order). */
export const SQUAD_ROLES: readonly PlayerRole[] = [...STARTING_ROLES, ...BENCH_ROLES]
const SQUAD_NUMBERS: readonly number[] = [...STARTING_NUMBERS, ...BENCH_NUMBERS]
/** The first season's starting year (seasons run autumn to spring: 2027-28). */
export const FIRST_SEASON = 2027

export interface CareerClub {
  id: string
  /** `SQUAD_ROLES.length` players in `SQUAD_ROLES` order. */
  squad: PlayerProfile[]
}

/** A finished season, kept for the career's record. */
export interface SeasonRecord {
  season: number
  champion: string
  /** The user's club's final place (1 = champion) and points. */
  place: number
  points: number
}

export interface Career {
  version: 1
  seed: number
  humanClub: string
  /** The season's starting year. */
  season: number
  clubs: CareerClub[]
  /** This season's league fixtures (`order` = round, 1-based; stage 'group', group 0). */
  fixtures: Fixture[]
  history: SeasonRecord[]
}

export function seasonLabel(season: number): string {
  return `${season}-${String((season + 1) % 100).padStart(2, '0')}`
}

/** A club's squad, generated from the career seed (the club's quality, mostly Finnish names). */
export function generateSquad(clubId: string, seed: number): PlayerProfile[] {
  const quality = teamById(clubId)?.quality ?? 60
  const rng = new SeededRandom(deriveSeed(seed, `career-squad:${clubId}`))
  return SQUAD_ROLES.map((role, i) => generatePlayer(rng, i, role, SQUAD_NUMBERS[i]!, quality))
}

/** A season's fixtures: a seeded order of the clubs, a round robin, then the same again home and away swapped. */
export function leagueFixtures(seed: number, season: number): Fixture[] {
  const rng = new SeededRandom(deriveSeed(seed, `league:${season}`))
  const order = [...CAREER_LEAGUE]
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i)
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  const first = roundRobinDays(order)
  const days = [...first, ...first.map((d) => d.map(([h, a]) => [a, h] as [string, string]))]
  const out: Fixture[] = []
  days.forEach((day, r) =>
    day.forEach(([home, away], i) =>
      out.push({ id: `s${season}-r${r + 1}-${i}`, stage: 'group', group: 0, order: r + 1, home, away }),
    ),
  )
  return out
}

/** Circle-method round robin (each team once a round, home and away alternating). */
function roundRobinDays(teams: readonly string[]): [string, string][][] {
  const list = [...teams]
  const n = list.length
  const days: [string, string][][] = []
  for (let d = 0; d < n - 1; d++) {
    const day: [string, string][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]!
      const b = list[n - 1 - i]!
      // The fixed first team alternates; the others by the pair's place.
      day.push((i === 0 ? d % 2 === 0 : (d + i) % 2 === 0) ? [a, b] : [b, a])
    }
    days.push(day)
    list.splice(1, 0, list.pop()!)
  }
  return days
}

export function createCareer(opts: { humanClub: string; seed: number; season?: number }): Career {
  const seed = opts.seed >>> 0
  const season = opts.season ?? FIRST_SEASON
  return {
    version: 1,
    seed,
    humanClub: opts.humanClub,
    season,
    clubs: CAREER_LEAGUE.map((id) => ({ id, squad: generateSquad(id, seed) })),
    fixtures: leagueFixtures(seed, season),
    history: [],
  }
}

export function clubSquad(c: Career, clubId: string): PlayerProfile[] {
  return c.clubs.find((x) => x.id === clubId)?.squad ?? []
}

/** The next round to play (1-based), or null when the season is over. */
export function currentRound(c: Career): number | null {
  let r: number | null = null
  for (const f of c.fixtures) if (!f.result && (r === null || f.order < r)) r = f.order
  return r
}

export function isSeasonOver(c: Career): boolean {
  return currentRound(c) === null
}

/** The user's club's fixture in this round. */
export function humanFixture(c: Career, round = currentRound(c)): Fixture | null {
  if (round === null) return null
  return (
    c.fixtures.find((f) => f.order === round && (f.home === c.humanClub || f.away === c.humanClub)) ?? null
  )
}

export function leagueStandings(c: Career): StandingRow[] {
  return leagueTable(CAREER_LEAGUE, c.fixtures)
}

export function leagueScorers(c: Career): ScorerRow[] {
  return topScorers(c)
}

const ratingKeys: Record<'GK' | 'OUT', (keyof PlayerAttributes)[]> = {
  GK: ['reflexes', 'handling', 'gkPositioning', 'oneOnOne', 'diving', 'distribution'],
  OUT: [
    'passing',
    'ballControl',
    'dribbling',
    'finishing',
    'tackling',
    'sprintSpeed',
    'stamina',
    'decisions',
    'positioning',
  ],
}

/** A player's overall rating (the mean of his role's key attributes). */
export function playerOverall(p: PlayerProfile): number {
  const keys = ratingKeys[p.position === 'GK' ? 'GK' : 'OUT']
  return Math.round(keys.reduce((s, k) => s + p.attributes[k], 0) / keys.length)
}

const squadNames = (c: Career, clubId: string): SquadName[] =>
  clubSquad(c, clubId).map((p) => ({ name: shortName(p.firstName, p.lastName), role: p.position }))

/** A quick, deterministic result from the clubs' qualities; goals credited to the clubs' own players. */
export function simulateLeagueFixture(c: Career, f: Fixture): FixtureResult {
  const rng = new SeededRandom(deriveSeed(c.seed, `career-match:${f.id}`))
  const qh = teamById(f.home)?.quality ?? 60
  const qa = teamById(f.away)?.quality ?? 60
  const rate = (q: number, o: number) => SIM_GOALS * Math.pow(2, (q - o) / SIM_QUALITY_DOUBLING)
  const result: FixtureResult = {
    home: poisson(rng, rate(qh, qa)),
    away: poisson(rng, rate(qa, qh)),
    goals: [],
    by: 'sim',
  }
  const credit = (teamId: string, n: number) => {
    const squad = squadNames(c, teamId)
    for (let i = 0; i < n; i++) {
      const scorer = pickWeighted(rng, squad)
      if (!scorer) continue
      const assist = rng.chance(0.7) ? (pickWeighted(rng, squad, scorer.name)?.name ?? null) : null
      result.goals.push({ teamId, scorer: scorer.name, assist })
    }
  }
  credit(f.home, result.home)
  credit(f.away, result.away)
  return result
}

function withResult(c: Career, fixtureId: string, result: FixtureResult): Career {
  return { ...c, fixtures: c.fixtures.map((f) => (f.id === fixtureId ? { ...f, result } : f)) }
}

/** Simulate the round's other fixtures (those still without a result, the user's excluded). */
function finishRound(c: Career, round: number): Career {
  let cur = c
  for (const f of c.fixtures)
    if (f.order === round && !f.result && f.home !== c.humanClub && f.away !== c.humanClub)
      cur = withResult(cur, f.id, simulateLeagueFixture(cur, f))
  return cur
}

/** The user's match in the current round has this result (played or simulated): the round is completed. */
export function recordHumanResult(c: Career, fixtureId: string, result: FixtureResult): Career {
  const f = c.fixtures.find((x) => x.id === fixtureId)
  if (!f || f.result || f.order !== currentRound(c)) return c
  return finishRound(withResult(c, fixtureId, result), f.order)
}

/** Simulate the user's next match and the rest of its round. */
export function simulateHumanRound(c: Career): Career {
  const f = humanFixture(c)
  return f ? recordHumanResult(c, f.id, simulateLeagueFixture(c, f)) : c
}

/** Simulate every round left this season. */
export function simulateRestOfSeason(c: Career): Career {
  let cur = c
  for (let guard = 0; guard < LEAGUE_ROUNDS && !isSeasonOver(cur); guard++) cur = simulateHumanRound(cur)
  return cur
}

/** The finished season's record, then the next season's fixtures (same squads). */
export function startNextSeason(c: Career): Career {
  if (!isSeasonOver(c)) return c
  const table = leagueStandings(c)
  const place = table.findIndex((r) => r.teamId === c.humanClub) + 1
  const record: SeasonRecord = {
    season: c.season,
    champion: table[0]!.teamId,
    place,
    points: table[place - 1]?.points ?? 0,
  }
  const season = c.season + 1
  return { ...c, season, fixtures: leagueFixtures(c.seed, season), history: [...c.history, record] }
}

// ------------------------------------------------------------------ saves

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function validProfile(v: unknown): v is PlayerProfile {
  return (
    isObj(v) &&
    isNum(v.id) &&
    typeof v.firstName === 'string' &&
    typeof v.lastName === 'string' &&
    isNum(v.age) &&
    isNum(v.shirtNumber) &&
    typeof v.position === 'string' &&
    isObj(v.attributes)
  )
}

function validResult(v: unknown): boolean {
  return isObj(v) && isNum(v.home) && isNum(v.away) && Array.isArray(v.goals)
}

/** A loaded save as a career, or null when it is not one (an unknown version or a broken shape). */
export function sanitizeCareer(v: unknown): Career | null {
  if (!isObj(v) || v.version !== 1 || !isNum(v.seed) || !isNum(v.season)) return null
  if (typeof v.humanClub !== 'string' || !CAREER_LEAGUE.includes(v.humanClub)) return null
  if (!Array.isArray(v.clubs) || !Array.isArray(v.fixtures) || !Array.isArray(v.history)) return null
  const clubs = v.clubs as unknown[]
  const ids = new Set(clubs.map((x) => (isObj(x) ? x.id : null)))
  if (CAREER_LEAGUE.some((id) => !ids.has(id))) return null
  for (const x of clubs)
    if (
      !isObj(x) ||
      !Array.isArray(x.squad) ||
      x.squad.length !== SQUAD_ROLES.length ||
      !x.squad.every(validProfile)
    )
      return null
  for (const f of v.fixtures as unknown[])
    if (
      !isObj(f) ||
      typeof f.id !== 'string' ||
      !isNum(f.order) ||
      !ids.has(f.home) ||
      !ids.has(f.away) ||
      (f.result !== undefined && !validResult(f.result))
    )
      return null
  return v as unknown as Career
}
