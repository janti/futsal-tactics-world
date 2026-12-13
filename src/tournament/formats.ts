import { TEAM_LIBRARY, type TeamDefinition } from '../data/teams'

/**
 * Generic tournament formats (group count and size, how many go through, the knockout rounds). They are
 * modelled on the usual futsal finals but carry no official participant lists or draws: those can only
 * come from a local, git-ignored file (`src/data/local/tournaments.json`, see `localTournaments.ts`).
 */
export type CompetitionId = 'euro-men' | 'euro-women' | 'world-men' | 'world-women'

export const COMPETITION_IDS: readonly CompetitionId[] = [
  'euro-men',
  'euro-women',
  'world-men',
  'world-women',
]

export interface TournamentFormat {
  id: CompetitionId
  category: 'men' | 'women'
  /** Number of groups (fixed by the format; teams can be moved, added and removed). */
  groups: number
  /** Teams per group in a draw. */
  groupSize: number
  /** The top teams of each group that go through. */
  advancePerGroup: number
  /** The best teams placed just below them across the groups that also go through. */
  bestThirds: number
  /** A match for third place between the losing semi-finalists. */
  thirdPlace: boolean
  /** Only European nations take part. */
  europeOnly: boolean
}

export const FORMATS: Record<CompetitionId, TournamentFormat> = {
  'euro-men': {
    id: 'euro-men',
    category: 'men',
    groups: 4,
    groupSize: 4,
    advancePerGroup: 2,
    bestThirds: 0,
    thirdPlace: true,
    europeOnly: true,
  },
  'euro-women': {
    id: 'euro-women',
    category: 'women',
    groups: 2,
    groupSize: 4,
    advancePerGroup: 2,
    bestThirds: 0,
    thirdPlace: true,
    europeOnly: true,
  },
  'world-men': {
    id: 'world-men',
    category: 'men',
    groups: 6,
    groupSize: 4,
    advancePerGroup: 2,
    bestThirds: 4,
    thirdPlace: true,
    europeOnly: false,
  },
  'world-women': {
    id: 'world-women',
    category: 'women',
    groups: 4,
    groupSize: 4,
    advancePerGroup: 2,
    bestThirds: 0,
    thirdPlace: true,
    europeOnly: false,
  },
}

/** European nations among the national teams (UEFA members). */
export const EUROPEAN_NATIONS: ReadonlySet<string> = new Set([
  'ESP',
  'POR',
  'KAZ',
  'UKR',
  'FRA',
  'CRO',
  'ITA',
  'CZE',
  'SLO',
  'POL',
  'NED',
  'SRB',
  'SVK',
  'GEO',
  'FIN',
  'BEL',
  'HUN',
  'SWE',
])

/** The national teams that can play in a competition, best ranked first. */
export function eligibleTeams(format: TournamentFormat): TeamDefinition[] {
  return TEAM_LIBRARY.filter(
    (t) => t.category === format.category && (!format.europeOnly || EUROPEAN_NATIONS.has(t.nation)),
  ).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
}

/** Number of teams in the knockout stage. */
export function qualifierCount(format: TournamentFormat): number {
  return format.groups * format.advancePerGroup + format.bestThirds
}

/** Fewest teams a group may have: enough to fill its places, plus one when best-placed teams also go. */
export function minGroupSize(format: TournamentFormat): number {
  return Math.max(2, format.advancePerGroup + (format.bestThirds > 0 ? 1 : 0))
}

export const MAX_GROUP_SIZE = 6
