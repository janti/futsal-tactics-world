import { SeededRandom, deriveSeed } from '../core/random/SeededRandom'
import { STARTING_NUMBERS, STARTING_ROLES, TEAM_LIBRARY, type TeamDefinition } from '../data/teams'
import { generatePlayer } from '../data/playerGenerator'
import { localRoster, rosterRole } from '../data/localRosters'
import type { PlayerRole } from '../simulation/MatchState'
import { FORMATS, MAX_GROUP_SIZE, minGroupSize, type CompetitionId, type TournamentFormat } from './formats'

/**
 * A national-team tournament (Euro or World Cup): a round-robin group stage, league tables with
 * head-to-head tiebreaks, a knockout bracket, the top scorers. Pure data and functions, no DOM; every
 * random choice comes from the tournament's seed, so a tournament replays the same from a save.
 */
export type KnockoutRound = 'r16' | 'qf' | 'sf' | 'third' | 'final'
export type Stage = 'group' | KnockoutRound

export interface GoalRecord {
  teamId: string
  scorer: string
  assist: string | null
}

export interface FixtureResult {
  home: number
  away: number
  /** Knockout: the draw went to extra time (goals above include it). */
  extraTime?: boolean
  /** Knockout: penalty shoot-out score after a draw [home, away]. */
  penalties?: [number, number]
  goals: GoalRecord[]
  /** Played by the human, or simulated. */
  by: 'human' | 'sim'
}

export interface Fixture {
  id: string
  stage: Stage
  /** Group index (group stage). */
  group?: number
  /** Matchday in the group stage, place in the round's bracket order in the knockout stage. */
  order: number
  home: string
  away: string
  result?: FixtureResult
}

export interface Tournament {
  version: 1
  competition: CompetitionId
  seed: number
  humanTeam: string
  /** Name of the local draw it came from, if any. */
  presetName?: string
  groups: string[][]
  fixtures: Fixture[]
}

export interface StandingRow {
  teamId: string
  group: number
  played: number
  won: number
  drawn: number
  lost: number
  gf: number
  ga: number
  points: number
}

const TEAM_BY_ID = new Map(TEAM_LIBRARY.map((t) => [t.id, t]))

export function teamById(id: string): TeamDefinition | undefined {
  return TEAM_BY_ID.get(id)
}

function rankOf(id: string): number {
  return teamById(id)?.rank ?? 99
}

// ------------------------------------------------------------------ draw and validation

/** Shuffle in place with the seeded RNG (Fisher-Yates). */
function shuffle<T>(rng: SeededRandom, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i)
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

/**
 * Draw the groups. `top`: the best ranked eligible teams take part; `random`: a random set of them.
 * The human's team always takes part. Teams go into pots by ranking, one from each pot per group.
 */
export function drawGroups(
  format: TournamentFormat,
  eligible: readonly string[],
  humanTeam: string,
  seed: number,
  mode: 'top' | 'random' = 'top',
): string[][] {
  const rng = new SeededRandom(deriveSeed(seed, 'draw'))
  const total = Math.min(eligible.length, format.groups * format.groupSize)
  let pool = mode === 'random' ? shuffle(rng, [...eligible]).slice(0, total) : eligible.slice(0, total)
  if (eligible.includes(humanTeam) && !pool.includes(humanTeam)) pool = [...pool.slice(0, -1), humanTeam]
  pool.sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b))
  const groups: string[][] = Array.from({ length: format.groups }, () => [])
  for (let p = 0; p < pool.length; p += format.groups) {
    const pot = shuffle(rng, pool.slice(p, p + format.groups))
    // Each pot is dealt to the groups in a random order (a short last pot leaves random groups short).
    const order = shuffle(
      rng,
      Array.from({ length: format.groups }, (_, i) => i),
    )
    pot.forEach((id, i) => groups[order[i]!]!.push(id))
  }
  return groups
}

/** Fill the groups' free places with random eligible teams not yet in the tournament. */
export function fillRandom(
  format: TournamentFormat,
  groups: string[][],
  eligible: readonly string[],
  seed: number,
): string[][] {
  const rng = new SeededRandom(deriveSeed(seed, 'fill'))
  const used = new Set(groups.flat())
  const free = shuffle(
    rng,
    eligible.filter((id) => !used.has(id)),
  )
  return groups.map((g) => {
    const out = [...g]
    while (out.length < format.groupSize && free.length > 0) out.push(free.pop()!)
    return out
  })
}

export type GroupsProblem =
  'groupCount' | 'groupTooSmall' | 'groupTooBig' | 'duplicate' | 'noHuman' | 'unknownTeam'

/** Why these groups cannot start the tournament, or null when they can. */
export function validateGroups(
  format: TournamentFormat,
  groups: readonly (readonly string[])[],
  humanTeam: string,
): GroupsProblem | null {
  if (groups.length !== format.groups) return 'groupCount'
  const all = groups.flat()
  if (all.some((id) => teamById(id)?.category !== format.category)) return 'unknownTeam'
  if (new Set(all).size !== all.length) return 'duplicate'
  if (!all.includes(humanTeam)) return 'noHuman'
  if (groups.some((g) => g.length < minGroupSize(format))) return 'groupTooSmall'
  if (groups.some((g) => g.length > MAX_GROUP_SIZE)) return 'groupTooBig'
  return null
}

// ------------------------------------------------------------------ fixtures

/** Round-robin pairings (circle method): matchday -> [home, away] pairs, each team once a matchday. */
export function roundRobin(teams: readonly string[]): [string, string][][] {
  const list: (string | null)[] = [...teams]
  if (list.length % 2 === 1) list.push(null)
  const n = list.length
  const days: [string, string][][] = []
  for (let d = 0; d < n - 1; d++) {
    const day: [string, string][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]!
      const b = list[n - 1 - i]!
      if (a !== null && b !== null) day.push(d % 2 === 0 ? [a, b] : [b, a])
    }
    days.push(day)
    // Keep the first, rotate the rest.
    list.splice(1, 0, list.pop()!)
  }
  return days
}

export function createTournament(opts: {
  competition: CompetitionId
  groups: string[][]
  humanTeam: string
  seed: number
  presetName?: string
}): Tournament {
  const fixtures: Fixture[] = []
  opts.groups.forEach((g, gi) => {
    roundRobin(g).forEach((day, d) =>
      day.forEach(([home, away], i) =>
        fixtures.push({ id: `g${gi}-${d}-${i}`, stage: 'group', group: gi, order: d, home, away }),
      ),
    )
  })
  // Play order: matchday by matchday, group by group.
  fixtures.sort((a, b) => a.order - b.order || a.group! - b.group!)
  return {
    version: 1,
    competition: opts.competition,
    seed: opts.seed >>> 0,
    humanTeam: opts.humanTeam,
    ...(opts.presetName ? { presetName: opts.presetName } : {}),
    groups: opts.groups.map((g) => [...g]),
    fixtures,
  }
}

// ------------------------------------------------------------------ tables

function emptyRow(teamId: string, group: number): StandingRow {
  return { teamId, group, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }
}

function addResult(rows: Map<string, StandingRow>, f: Fixture): void {
  const r = f.result
  const h = rows.get(f.home)
  const a = rows.get(f.away)
  if (!r || !h || !a) return
  h.played++
  a.played++
  h.gf += r.home
  h.ga += r.away
  a.gf += r.away
  a.ga += r.home
  if (r.home > r.away) {
    h.won++
    a.lost++
    h.points += 3
  } else if (r.home < r.away) {
    a.won++
    h.lost++
    a.points += 3
  } else {
    h.drawn++
    a.drawn++
    h.points++
    a.points++
  }
}

const gd = (r: StandingRow) => r.gf - r.ga

/**
 * Order teams level on points: head-to-head points, goal difference and goals among them (applied again
 * to a smaller set still level), then overall goal difference and goals, then the world ranking.
 */
function breakTies(tied: StandingRow[], fixtures: readonly Fixture[]): StandingRow[] {
  if (tied.length < 2) return tied
  const ids = new Set(tied.map((r) => r.teamId))
  const mini = new Map(tied.map((r) => [r.teamId, emptyRow(r.teamId, r.group)]))
  for (const f of fixtures) if (ids.has(f.home) && ids.has(f.away)) addResult(mini, f)
  const key = (r: StandingRow) => {
    const m = mini.get(r.teamId)!
    return [m.points, gd(m), m.gf]
  }
  const sorted = [...tied].sort((a, b) => cmpKeys(key(b), key(a)))
  const out: StandingRow[] = []
  for (let i = 0; i < sorted.length;) {
    let j = i + 1
    while (j < sorted.length && cmpKeys(key(sorted[i]!), key(sorted[j]!)) === 0) j++
    const level = sorted.slice(i, j)
    if (level.length > 1 && level.length < tied.length) out.push(...breakTies(level, fixtures))
    else
      out.push(
        ...level.sort(
          (a, b) =>
            gd(b) - gd(a) ||
            b.gf - a.gf ||
            rankOf(a.teamId) - rankOf(b.teamId) ||
            a.teamId.localeCompare(b.teamId),
        ),
      )
    i = j
  }
  return out
}

function cmpKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!
  return 0
}

/** A group's league table, best first. */
export function groupTable(t: Tournament, group: number): StandingRow[] {
  const fixtures = t.fixtures.filter((f) => f.stage === 'group' && f.group === group)
  return leagueTable(t.groups[group]!, fixtures, group)
}

/** A league table of these teams from these fixtures (played ones count), best first; also the career league. */
export function leagueTable(teams: readonly string[], all: readonly Fixture[], group = 0): StandingRow[] {
  const rows = new Map(teams.map((id) => [id, emptyRow(id, group)]))
  const fixtures = all.filter((f) => f.result)
  for (const f of fixtures) addResult(rows, f)
  const byPoints = [...rows.values()].sort((a, b) => b.points - a.points)
  const out: StandingRow[] = []
  for (let i = 0; i < byPoints.length;) {
    let j = i + 1
    while (j < byPoints.length && byPoints[j]!.points === byPoints[i]!.points) j++
    out.push(...breakTies(byPoints.slice(i, j), fixtures))
    i = j
  }
  return out
}

/** Rows of the same place from different groups (no head-to-head): points, goal difference, goals, rank. */
export function rankAcrossGroups(rows: StandingRow[]): StandingRow[] {
  return [...rows].sort(
    (a, b) =>
      b.points - a.points ||
      gd(b) - gd(a) ||
      b.gf - a.gf ||
      rankOf(a.teamId) - rankOf(b.teamId) ||
      a.teamId.localeCompare(b.teamId),
  )
}

/** The best teams in the first place below the direct qualifying places. */
export function bestThirds(t: Tournament): StandingRow[] {
  const format = FORMATS[t.competition]
  if (format.bestThirds === 0) return []
  const rows = t.groups
    .map((_, g) => groupTable(t, g)[format.advancePerGroup])
    .filter((r): r is StandingRow => r !== undefined)
  return rankAcrossGroups(rows).slice(0, format.bestThirds)
}

// ------------------------------------------------------------------ knockout

const ROUND_BY_SIZE: Record<number, KnockoutRound> = { 16: 'r16', 8: 'qf', 4: 'sf', 2: 'final' }
export const KNOCKOUT_ORDER: readonly KnockoutRound[] = ['r16', 'qf', 'sf', 'third', 'final']

/** Bracket order of seeds 1..n: seed 1 and 2 can only meet in the final (1v n, ...). */
export function bracketSeeds(n: number): number[] {
  let seeds = [1]
  while (seeds.length < n) {
    const m = seeds.length * 2 + 1
    seeds = seeds.flatMap((s) => [s, m - s])
  }
  return seeds
}

/**
 * The first knockout round: qualifiers seeded (group winners by record, then runners-up, then the best
 * of the next place), 1 v n, 2 v n-1...; a pair from the same group swaps its lower seed with another
 * pair's where that splits both.
 */
export function firstKnockoutPairs(t: Tournament): [string, string][] {
  const format = FORMATS[t.competition]
  const tables = t.groups.map((_, g) => groupTable(t, g))
  const seeded: StandingRow[] = []
  for (let place = 0; place < format.advancePerGroup; place++)
    seeded.push(...rankAcrossGroups(tables.map((tb) => tb[place]).filter((r): r is StandingRow => !!r)))
  seeded.push(...bestThirds(t))
  const order = bracketSeeds(seeded.length)
  const pairs: [StandingRow, StandingRow][] = []
  for (let i = 0; i < order.length; i += 2) pairs.push([seeded[order[i]! - 1]!, seeded[order[i + 1]! - 1]!])
  const same = (p: [StandingRow, StandingRow]) => p[0].group === p[1].group
  for (let i = 0; i < pairs.length; i++) {
    if (!same(pairs[i]!)) continue
    for (let j = 0; j < pairs.length; j++) {
      if (j === i) continue
      const a = pairs[i]!
      const b = pairs[j]!
      if (a[0].group !== b[1].group && b[0].group !== a[1].group) {
        ;[a[1], b[1]] = [b[1], a[1]]
        break
      }
    }
  }
  return pairs.map(([a, b]) => [a.teamId, b.teamId])
}

export function fixtureWinner(f: Fixture): string | null {
  const r = f.result
  if (!r) return null
  if (r.home !== r.away) return r.home > r.away ? f.home : f.away
  if (r.penalties) return r.penalties[0] > r.penalties[1] ? f.home : f.away
  return null
}

export function fixtureLoser(f: Fixture): string | null {
  const w = fixtureWinner(f)
  return w === null ? null : w === f.home ? f.away : f.home
}

function roundFixtures(t: Tournament, round: Stage): Fixture[] {
  return t.fixtures.filter((f) => f.stage === round).sort((a, b) => a.order - b.order)
}

/**
 * Create the next stage's fixtures once the current one is complete (first knockout round after the
 * groups; the next round, or the final and the third-place match after the semi-finals). Returns the
 * tournament unchanged when nothing is due.
 */
export function advance(t: Tournament): Tournament {
  if (t.fixtures.some((f) => !f.result)) return t
  const format = FORMATS[t.competition]
  const add = (round: KnockoutRound, pairs: [string, string][]): Tournament => ({
    ...t,
    fixtures: [
      ...t.fixtures,
      ...pairs.map(([home, away], i) => ({ id: `${round}-${i}`, stage: round, order: i, home, away })),
    ],
  })
  const ko = t.fixtures.filter((f) => f.stage !== 'group')
  if (ko.length === 0) {
    const pairs = firstKnockoutPairs(t)
    return add(ROUND_BY_SIZE[pairs.length * 2] ?? 'final', pairs)
  }
  if (ko.some((f) => f.stage === 'final')) return t
  const last = (['r16', 'qf', 'sf'] as const).filter((r) => ko.some((f) => f.stage === r)).pop()!
  const done = roundFixtures(t, last)
  const pairs: [string, string][] = []
  for (let i = 0; i + 1 < done.length; i += 2)
    pairs.push([fixtureWinner(done[i]!)!, fixtureWinner(done[i + 1]!)!])
  if (last === 'sf') {
    const withFinal = add('final', pairs)
    if (!format.thirdPlace) return withFinal
    const third: Fixture = {
      id: 'third-0',
      stage: 'third',
      order: 0,
      home: fixtureLoser(done[0]!)!,
      away: fixtureLoser(done[1]!)!,
    }
    // The third-place match is played before the final.
    const finals = withFinal.fixtures.filter((f) => f.stage === 'final')
    return { ...t, fixtures: [...t.fixtures, third, ...finals] }
  }
  return add(ROUND_BY_SIZE[pairs.length * 2] ?? 'final', pairs)
}

export function isFinished(t: Tournament): boolean {
  return t.fixtures.some((f) => f.stage === 'final' && f.result)
}

/** The next fixture to play (after `advance`), or null. */
export function nextFixture(t: Tournament): Fixture | null {
  return t.fixtures.find((f) => !f.result) ?? null
}

export function involvesHuman(t: Tournament, f: Fixture): boolean {
  return f.home === t.humanTeam || f.away === t.humanTeam
}

/** The human's team has no match left: not through from the groups, or beaten in the knockout stage. */
export function humanEliminated(t: Tournament): boolean {
  const ko = t.fixtures.filter((f) => f.stage !== 'group')
  if (ko.length === 0) return false
  const first = ko.filter((f) => f.stage === ko[0]!.stage)
  if (!first.some((f) => involvesHuman(t, f))) return true
  return (
    ko.some((f) => {
      if (fixtureLoser(f) !== t.humanTeam) return false
      // A beaten semi-finalist still plays for third place.
      return f.stage !== 'sf' || !FORMATS[t.competition].thirdPlace
    }) || t.fixtures.some((f) => f.stage === 'third' && f.result && involvesHuman(t, f))
  )
}

export function setResult(t: Tournament, fixtureId: string, result: FixtureResult): Tournament {
  return advance({ ...t, fixtures: t.fixtures.map((f) => (f.id === fixtureId ? { ...f, result } : f)) })
}

// ------------------------------------------------------------------ simulation

/** Average goals per team in a 2 x 20 min futsal match between equal sides. */
export const SIM_GOALS = 3
/** Quality points that double the goal rate. */
export const SIM_QUALITY_DOUBLING = 30

export function poisson(rng: SeededRandom, lambda: number): number {
  const l = Math.exp(-lambda)
  let k = 0
  let p = 1
  do {
    k++
    p *= rng.next()
  } while (p > l && k < 30)
  return k - 1
}

/** A penalty shoot-out: five each, then sudden death. */
export function shootout(rng: SeededRandom, qa: number, qb: number): [number, number] {
  const p = (q: number, o: number) => Math.min(0.88, Math.max(0.6, 0.75 + (q - o) * 0.004))
  const pa = p(qa, qb)
  const pb = p(qb, qa)
  let a = 0
  let b = 0
  for (let i = 0; i < 5; i++) {
    if (rng.chance(pa)) a++
    if (a > b + (5 - i) || b > a + (4 - i)) break
    if (rng.chance(pb)) b++
    if (a > b + (4 - i) || b > a + (4 - i)) break
  }
  while (a === b) {
    if (rng.chance(pa)) a++
    if (rng.chance(pb)) b++
  }
  return [a, b]
}

const SCORER_WEIGHT: Record<PlayerRole, number> = { GK: 0.1, FIXO: 1.5, ALA_L: 2.5, ALA_R: 2.5, PIVOT: 3 }
const SQUAD_ROLES: PlayerRole[] = [
  ...STARTING_ROLES,
  'FIXO',
  'ALA_L',
  'ALA_R',
  'PIVOT',
  'ALA_L',
  'PIVOT',
  'FIXO',
]

/** A name as the match screens write it: "A. Lastname". */
export function shortName(first: string, last: string): string {
  return first ? `${first[0]}. ${last}` : last
}

export interface SquadName {
  name: string
  role: PlayerRole
}

/**
 * The names a simulated match credits goals to: the local roster when there is one, otherwise a squad
 * generated from the tournament's seed (the same names through the tournament).
 */
export function tournamentSquad(teamId: string, seed: number): SquadName[] {
  const roster = localRoster(teamId)
  if (roster) {
    return roster.map((p) => {
      const role = rosterRole(p)
      const parts = p.name.trim().split(/\s+/)
      const name =
        parts.length > 1 ? shortName(parts.slice(0, -1).join(' '), parts[parts.length - 1]!) : parts[0]!
      return { name, role: role === 'ALA' ? 'ALA_L' : (role ?? 'ALA_R') }
    })
  }
  const def = teamById(teamId)
  const rng = new SeededRandom(deriveSeed(seed, `squad:${teamId}`))
  return SQUAD_ROLES.map((role, i) => {
    const p = generatePlayer(rng, i, role, STARTING_NUMBERS[i] ?? 20 + i, def?.quality ?? 70, {
      nation: def?.nation,
      women: def?.category === 'women',
    })
    return { name: shortName(p.firstName, p.lastName), role }
  })
}

export function pickWeighted(rng: SeededRandom, squad: SquadName[], exclude?: string): SquadName | null {
  const list = squad.filter((p) => p.name !== exclude)
  const total = list.reduce((s, p) => s + SCORER_WEIGHT[p.role], 0)
  let x = rng.next() * total
  for (const p of list) {
    x -= SCORER_WEIGHT[p.role]
    if (x <= 0) return p
  }
  return list[list.length - 1] ?? null
}

/** A quick, deterministic result from the teams' qualities (goals credited to squad names). */
export function simulateFixture(t: Tournament, f: Fixture): FixtureResult {
  const rng = new SeededRandom(deriveSeed(t.seed, `match:${f.id}`))
  const qh = teamById(f.home)?.quality ?? 70
  const qa = teamById(f.away)?.quality ?? 70
  const rate = (q: number, o: number) => SIM_GOALS * Math.pow(2, (q - o) / SIM_QUALITY_DOUBLING)
  let home = poisson(rng, rate(qh, qa))
  let away = poisson(rng, rate(qa, qh))
  const result: FixtureResult = { home, away, goals: [], by: 'sim' }
  if (f.stage !== 'group' && home === away) {
    // Extra time: 2 x 5 minutes, a quarter of a match.
    home += poisson(rng, rate(qh, qa) / 4)
    away += poisson(rng, rate(qa, qh) / 4)
    result.home = home
    result.away = away
    result.extraTime = true
    if (home === away) result.penalties = shootout(rng, qh, qa)
  }
  const credit = (teamId: string, n: number) => {
    const squad = tournamentSquad(teamId, t.seed)
    for (let i = 0; i < n; i++) {
      const scorer = pickWeighted(rng, squad)
      if (!scorer) continue
      const assist = rng.chance(0.7) ? (pickWeighted(rng, squad, scorer.name)?.name ?? null) : null
      result.goals.push({ teamId, scorer: scorer.name, assist })
    }
  }
  credit(f.home, home)
  credit(f.away, away)
  return result
}

/** A knockout draw the human played: settled by a (simulated) penalty shoot-out. */
export function settleHumanDraw(t: Tournament, f: Fixture, result: FixtureResult): FixtureResult {
  if (f.stage === 'group' || result.home !== result.away) return result
  const rng = new SeededRandom(deriveSeed(t.seed, `pens:${f.id}`))
  return {
    ...result,
    penalties: shootout(rng, teamById(f.home)?.quality ?? 70, teamById(f.away)?.quality ?? 70),
  }
}

/**
 * Simulate every fixture until the human's next match. Once the human's team is out it stops (the rest
 * goes round by round with `simulateRound`) unless `toEnd`.
 */
export function simulateUntilHuman(t: Tournament, toEnd = false): Tournament {
  let cur = advance(t)
  for (let guard = 0; guard < 500; guard++) {
    const f = nextFixture(cur)
    if (!f || (!toEnd && (involvesHuman(cur, f) || humanEliminated(cur)))) break
    cur = setResult(cur, f.id, simulateFixture(cur, f))
  }
  return cur
}

/** Simulate the rest of the current stage (a knockout round, or the whole group stage). */
export function simulateRound(t: Tournament): Tournament {
  let cur = advance(t)
  const stage = nextFixture(cur)?.stage
  if (!stage) return cur
  for (let guard = 0; guard < 500; guard++) {
    const f = cur.fixtures.find((x) => !x.result && x.stage === stage)
    if (!f) break
    cur = setResult(cur, f.id, simulateFixture(cur, f))
  }
  return cur
}

// ------------------------------------------------------------------ awards

export interface ScorerRow {
  teamId: string
  name: string
  goals: number
  assists: number
}

export function topScorers(t: Pick<Tournament, 'fixtures'>): ScorerRow[] {
  const rows = new Map<string, ScorerRow>()
  const row = (teamId: string, name: string) => {
    const key = `${teamId}|${name}`
    let r = rows.get(key)
    if (!r) rows.set(key, (r = { teamId, name, goals: 0, assists: 0 }))
    return r
  }
  for (const f of t.fixtures) {
    for (const g of f.result?.goals ?? []) {
      row(g.teamId, g.scorer).goals++
      if (g.assist) row(g.teamId, g.assist).assists++
    }
  }
  return [...rows.values()]
    .filter((r) => r.goals > 0 || r.assists > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.name.localeCompare(b.name))
}

export interface Podium {
  champion: string
  runnerUp: string
  /** The third-place winner, or both losing semi-finalists without a third-place match. */
  third: string[]
}

export function podium(t: Tournament): Podium | null {
  const final = t.fixtures.find((f) => f.stage === 'final')
  if (!final || !final.result) return null
  const thirdMatch = t.fixtures.find((f) => f.stage === 'third')
  const semis = t.fixtures.filter((f) => f.stage === 'sf')
  const third = thirdMatch
    ? [fixtureWinner(thirdMatch)].filter((x): x is string => x !== null)
    : semis.map(fixtureLoser).filter((x): x is string => x !== null)
  return { champion: fixtureWinner(final)!, runnerUp: fixtureLoser(final)!, third }
}

/** Player of the tournament: goals count double, assists once; a better finish breaks a tie. */
export function bestPlayer(t: Tournament): ScorerRow | null {
  const p = podium(t)
  const finish = (id: string) =>
    !p ? 0 : id === p.champion ? 3 : id === p.runnerUp ? 2 : p.third.includes(id) ? 1 : 0
  const rows = topScorers(t)
  rows.sort(
    (a, b) =>
      b.goals * 2 + b.assists - (a.goals * 2 + a.assists) ||
      finish(b.teamId) - finish(a.teamId) ||
      b.goals - a.goals ||
      a.name.localeCompare(b.name),
  )
  return rows[0] ?? null
}

// ------------------------------------------------------------------ saving

/** A saved tournament, checked: unknown competitions, teams or a broken shape give null. */
export function sanitizeTournament(v: unknown): Tournament | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Partial<Tournament>
  if (o.version !== 1 || typeof o.competition !== 'string' || !(o.competition in FORMATS)) return null
  if (typeof o.seed !== 'number' || typeof o.humanTeam !== 'string') return null
  if (!Array.isArray(o.groups) || !Array.isArray(o.fixtures)) return null
  const known = (id: unknown) => typeof id === 'string' && TEAM_BY_ID.has(id)
  if (!o.groups.every((g) => Array.isArray(g) && g.every(known))) return null
  const fixturesOk = o.fixtures.every(
    (f) =>
      f &&
      typeof f.id === 'string' &&
      typeof f.stage === 'string' &&
      typeof f.order === 'number' &&
      known(f.home) &&
      known(f.away) &&
      (f.result === undefined ||
        (typeof f.result.home === 'number' &&
          typeof f.result.away === 'number' &&
          Array.isArray(f.result.goals))),
  )
  if (!fixturesOk || !known(o.humanTeam)) return null
  return o as Tournament
}
