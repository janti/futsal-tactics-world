import type { TeamTactics } from '../simulation/Tactics'
import type { PlayerRole } from '../simulation/MatchState'

export type TeamCategory = 'club' | 'men' | 'women'

/**
 * Team identities. Clubs are provisional fictional names (see GAME_DESIGN.md; check for accidental
 * conflicts with existing clubs before any public release). National teams use the country name and
 * plain colours only — no federation crests or logos — and fictional, generated players; real squads
 * can only come from a local, git-ignored file (src/data/local).
 */
export interface TeamDefinition {
  /** Stable id, also the key for local rosters (e.g. "FIN-M", "ESP-W"). */
  id: string
  category: TeamCategory
  /** Nation code for the name pool (fictional names) and nationality. */
  nation: string
  name: string
  /** Finnish display name, when different. */
  nameFi?: string
  shortName: string
  primaryColor: number
  secondaryColor: number
  numberColor: number
  quality: number
  /** Place in the futsal world ranking (national teams only). */
  rank?: number
  /** The team's usual tactics (the computer plays them; defaults otherwise). */
  tactics?: Partial<TeamTactics>
}

/** Playing styles of the national teams (generic futsal stereotypes, freely adjustable). */
const NATION_TACTICS: Record<string, Partial<TeamTactics>> = {
  ESP: { formation: '4-0', pressing: 'high' },
  POR: { formation: '3-1', pressing: 'high' },
  BRA: { formation: '4-0', pressing: 'mid' },
  ARG: { formation: '3-1', pressing: 'mid' },
  ITA: { formation: '2-2', pressing: 'mid' },
  IRN: { formation: '3-1', pressing: 'high' },
  KAZ: { formation: '2-2', pressing: 'low' },
  UKR: { formation: '3-1', pressing: 'mid' },
  JPN: { formation: '4-0', pressing: 'high' },
  THA: { formation: '4-0', pressing: 'mid' },
  CRO: { formation: '3-1', pressing: 'low' },
}

/**
 * The futsal world rankings the national teams follow (top 30 men, top 30 women), as of late 2025: after
 * the 2024 men's and the 2025 women's Futsal World Cups. Russia, suspended from FIFA competitions, is left
 * out and the next nation moves up. Only the order matters to the game; update it freely.
 */
export const NATIONAL_TEAM_COUNT = 30
/** Team quality of rank 1 and rank 30 (all are top futsal nations, so the spread stays modest). */
export const NATIONAL_QUALITY = {
  men: { best: 82, last: 72 },
  women: { best: 80, last: 70 },
} as const

/** Quality from a ranking place: linear from the best to the 30th. */
export function qualityForRank(category: 'men' | 'women', rank: number): number {
  const q = NATIONAL_QUALITY[category]
  return Math.round(q.best - ((q.best - q.last) * (rank - 1)) / (NATIONAL_TEAM_COUNT - 1))
}

export const TEAM_LIBRARY: TeamDefinition[] = [
  {
    id: 'KFU',
    category: 'club',
    nation: 'FIN',
    name: 'Kuopio Futsal United',
    shortName: 'KFU',
    primaryColor: 0x1f5fbf,
    secondaryColor: 0xf2f5f8,
    numberColor: 0xffffff,
    quality: 64,
  },
  {
    id: 'HCF',
    category: 'club',
    nation: 'FIN',
    name: 'Helsinki City Futsal',
    shortName: 'HCF',
    primaryColor: 0xd23a2f,
    secondaryColor: 0x1a1a1a,
    numberColor: 0xffffff,
    quality: 64,
  },
  {
    id: 'TAM',
    category: 'club',
    nation: 'FIN',
    name: 'Tampere Athletic',
    shortName: 'TAM',
    primaryColor: 0xf0c419,
    secondaryColor: 0x101923,
    numberColor: 0x101923,
    quality: 62,
    tactics: { formation: '4-0', pressing: 'high' },
  },
  {
    id: 'ONS',
    category: 'club',
    nation: 'FIN',
    name: 'Oulu Northern Stars',
    shortName: 'ONS',
    primaryColor: 0x1d8a5a,
    secondaryColor: 0xf2f5f8,
    numberColor: 0xffffff,
    quality: 61,
    tactics: { formation: '2-2', pressing: 'low' },
  },
  ...nationalTeams(),
  // The rest of the career league's 12 clubs (M9a), after the national teams so the saved Quick Match
  // team indices keep pointing at the same teams. Provisional fictional names, like the four above.
  ...careerClubs(),
]

/** Eight more fictional Finnish clubs: with the four above, the career league (`src/career`). */
function careerClubs(): TeamDefinition[] {
  const club = (
    id: string,
    name: string,
    primaryColor: number,
    secondaryColor: number,
    numberColor: number,
    quality: number,
    tactics?: Partial<TeamTactics>,
  ): TeamDefinition => ({
    id,
    category: 'club',
    nation: 'FIN',
    name,
    shortName: id,
    primaryColor,
    secondaryColor,
    numberColor,
    quality,
    ...(tactics ? { tactics } : {}),
  })
  return [
    club('LLF', 'Lahti Lakeside Futsal', 0x2b9fd8, 0xffffff, 0xffffff, 63, { pressing: 'high' }),
    club('TUH', 'Turku Harbour', 0x0f2b5b, 0xe8c547, 0xe8c547, 62),
    club('JYP', 'Jyväskylä Pines', 0x2e6b30, 0xf2f5f8, 0xffffff, 60, { formation: '4-0' }),
    club('VWW', 'Vaasa Westwind', 0x6a2c91, 0xf2f5f8, 0xffffff, 59),
    club('ROA', 'Rovaniemi Aurora', 0x14a39a, 0x101923, 0x101923, 58, { pressing: 'low' }),
    club('JRS', 'Joensuu Riverside', 0xe0731d, 0x1a1a1a, 0x1a1a1a, 57),
    club('SEP', 'Seinäjoki Plains', 0xc9c9c9, 0xb3122e, 0xb3122e, 56, { formation: '2-2' }),
    club('KLH', 'Kotka Lighthouse', 0xb3122e, 0xf2f5f8, 0xffffff, 55),
  ]
}

/** National teams (men's and women's): country names, plain national colours, fictional players. */
function nationalTeams(): TeamDefinition[] {
  const nations: {
    code: string
    name: string
    nameFi: string
    primary: number
    secondary: number
    number: number
    menRank?: number
    womenRank?: number
  }[] = [
    {
      code: 'BRA',
      name: 'Brazil',
      nameFi: 'Brasilia',
      primary: 0xf7d917,
      secondary: 0x1d6f3a,
      number: 0x1d4f9e,
      menRank: 1,
      womenRank: 1,
    },
    {
      code: 'ESP',
      name: 'Spain',
      nameFi: 'Espanja',
      primary: 0xc8102e,
      secondary: 0xf1bf00,
      number: 0xf1bf00,
      menRank: 2,
      womenRank: 2,
    },
    {
      code: 'ARG',
      name: 'Argentina',
      nameFi: 'Argentiina',
      primary: 0x75aadb,
      secondary: 0xf2f5f8,
      number: 0x101923,
      menRank: 3,
      womenRank: 4,
    },
    {
      code: 'POR',
      name: 'Portugal',
      nameFi: 'Portugali',
      primary: 0x8b1e2d,
      secondary: 0x046a38,
      number: 0xf2f5f8,
      menRank: 4,
      womenRank: 3,
    },
    {
      code: 'IRN',
      name: 'Iran',
      nameFi: 'Iran',
      primary: 0xda1f26,
      secondary: 0xf2f5f8,
      number: 0xf2f5f8,
      menRank: 5,
      womenRank: 7,
    },
    {
      code: 'MAR',
      name: 'Morocco',
      nameFi: 'Marokko',
      primary: 0xc1272d,
      secondary: 0x006233,
      number: 0xf2f5f8,
      menRank: 6,
      womenRank: 11,
    },
    {
      code: 'KAZ',
      name: 'Kazakhstan',
      nameFi: 'Kazakstan',
      primary: 0x00afca,
      secondary: 0xfec50c,
      number: 0xfec50c,
      menRank: 7,
    },
    {
      code: 'UKR',
      name: 'Ukraine',
      nameFi: 'Ukraina',
      primary: 0xffd500,
      secondary: 0x005bbb,
      number: 0x005bbb,
      menRank: 8,
      womenRank: 9,
    },
    {
      code: 'FRA',
      name: 'France',
      nameFi: 'Ranska',
      primary: 0x1f3a93,
      secondary: 0xf2f5f8,
      number: 0xf2f5f8,
      menRank: 9,
    },
    {
      code: 'CRO',
      name: 'Croatia',
      nameFi: 'Kroatia',
      primary: 0xf2f5f8,
      secondary: 0xd0102e,
      number: 0x171796,
      menRank: 10,
      womenRank: 18,
    },
    {
      code: 'ITA',
      name: 'Italy',
      nameFi: 'Italia',
      primary: 0x0b4fa2,
      secondary: 0xf2f5f8,
      number: 0xf2f5f8,
      menRank: 11,
      womenRank: 5,
    },
    {
      code: 'PAR',
      name: 'Paraguay',
      nameFi: 'Paraguay',
      primary: 0xd52b1e,
      secondary: 0xf2f5f8,
      number: 0x0038a8,
      menRank: 12,
      womenRank: 16,
    },
    {
      code: 'JPN',
      name: 'Japan',
      nameFi: 'Japani',
      primary: 0x0d2c6c,
      secondary: 0xf2f5f8,
      number: 0xf2f5f8,
      menRank: 13,
      womenRank: 6,
    },
    {
      code: 'THA',
      name: 'Thailand',
      nameFi: 'Thaimaa',
      primary: 0x1d3f8f,
      secondary: 0xd0102e,
      number: 0xf2f5f8,
      menRank: 14,
      womenRank: 10,
    },
    {
      code: 'UZB',
      name: 'Uzbekistan',
      nameFi: 'Uzbekistan',
      primary: 0xf2f5f8,
      secondary: 0x0099b5,
      number: 0x0099b5,
      menRank: 15,
    },
    {
      code: 'CZE',
      name: 'Czechia',
      nameFi: 'Tšekki',
      primary: 0xd7141a,
      secondary: 0x11457e,
      number: 0xf2f5f8,
      menRank: 16,
      womenRank: 19,
    },
    {
      code: 'VEN',
      name: 'Venezuela',
      nameFi: 'Venezuela',
      primary: 0x7a1f2b,
      secondary: 0xfcd116,
      number: 0xfcd116,
      menRank: 17,
      womenRank: 17,
    },
    {
      code: 'SLO',
      name: 'Slovenia',
      nameFi: 'Slovenia',
      primary: 0xf2f5f8,
      secondary: 0x005da4,
      number: 0x005da4,
      menRank: 18,
    },
    {
      code: 'POL',
      name: 'Poland',
      nameFi: 'Puola',
      primary: 0xf2f5f8,
      secondary: 0xdc143c,
      number: 0xdc143c,
      menRank: 19,
      womenRank: 14,
    },
    {
      code: 'AFG',
      name: 'Afghanistan',
      nameFi: 'Afganistan',
      primary: 0xd0102e,
      secondary: 0x101923,
      number: 0xf2f5f8,
      menRank: 20,
    },
    {
      code: 'COL',
      name: 'Colombia',
      nameFi: 'Kolumbia',
      primary: 0xfcd116,
      secondary: 0x003893,
      number: 0x003893,
      menRank: 21,
      womenRank: 8,
    },
    {
      code: 'NED',
      name: 'Netherlands',
      nameFi: 'Alankomaat',
      primary: 0xf36c21,
      secondary: 0x101923,
      number: 0x101923,
      menRank: 22,
      womenRank: 13,
    },
    {
      code: 'SRB',
      name: 'Serbia',
      nameFi: 'Serbia',
      primary: 0xc6363c,
      secondary: 0x0c4076,
      number: 0xf2f5f8,
      menRank: 23,
    },
    {
      code: 'SVK',
      name: 'Slovakia',
      nameFi: 'Slovakia',
      primary: 0x0b4ea2,
      secondary: 0xf2f5f8,
      number: 0xf2f5f8,
      menRank: 24,
      womenRank: 20,
    },
    {
      code: 'GEO',
      name: 'Georgia',
      nameFi: 'Georgia',
      primary: 0xf2f5f8,
      secondary: 0xe8112d,
      number: 0xe8112d,
      menRank: 25,
    },
    {
      code: 'FIN',
      name: 'Finland',
      nameFi: 'Suomi',
      primary: 0xf2f5f8,
      secondary: 0x1d3f8f,
      number: 0x1d3f8f,
      menRank: 26,
      womenRank: 15,
    },
    {
      code: 'KGZ',
      name: 'Kyrgyzstan',
      nameFi: 'Kirgisia',
      primary: 0xe8112d,
      secondary: 0xffef00,
      number: 0xffef00,
      menRank: 27,
    },
    {
      code: 'VIE',
      name: 'Vietnam',
      nameFi: 'Vietnam',
      primary: 0xda251d,
      secondary: 0xffcd00,
      number: 0xffcd00,
      menRank: 28,
      womenRank: 21,
    },
    {
      code: 'BEL',
      name: 'Belgium',
      nameFi: 'Belgia',
      primary: 0xc8102e,
      secondary: 0x101923,
      number: 0xfae042,
      menRank: 29,
      womenRank: 29,
    },
    {
      code: 'PAN',
      name: 'Panama',
      nameFi: 'Panama',
      primary: 0xd21034,
      secondary: 0x005293,
      number: 0xf2f5f8,
      menRank: 30,
      womenRank: 26,
    },
    {
      code: 'HUN',
      name: 'Hungary',
      nameFi: 'Unkari',
      primary: 0xce2939,
      secondary: 0x477050,
      number: 0xf2f5f8,
      womenRank: 12,
    },
    {
      code: 'PHI',
      name: 'Philippines',
      nameFi: 'Filippiinit',
      primary: 0x0038a8,
      secondary: 0xce1126,
      number: 0xf2f5f8,
      womenRank: 22,
    },
    {
      code: 'CAN',
      name: 'Canada',
      nameFi: 'Kanada',
      primary: 0xd80621,
      secondary: 0xf2f5f8,
      number: 0xf2f5f8,
      womenRank: 23,
    },
    {
      code: 'CHI',
      name: 'Chile',
      nameFi: 'Chile',
      primary: 0xd52b1e,
      secondary: 0x0039a6,
      number: 0xf2f5f8,
      womenRank: 24,
    },
    {
      code: 'URU',
      name: 'Uruguay',
      nameFi: 'Uruguay',
      primary: 0x5cbfeb,
      secondary: 0x101923,
      number: 0x101923,
      womenRank: 25,
    },
    {
      code: 'CRC',
      name: 'Costa Rica',
      nameFi: 'Costa Rica',
      primary: 0xce1126,
      secondary: 0x002b7f,
      number: 0xf2f5f8,
      womenRank: 27,
    },
    {
      code: 'NZL',
      name: 'New Zealand',
      nameFi: 'Uusi-Seelanti',
      primary: 0xf2f5f8,
      secondary: 0x101923,
      number: 0x101923,
      womenRank: 28,
    },
    {
      code: 'SWE',
      name: 'Sweden',
      nameFi: 'Ruotsi',
      primary: 0xfecc02,
      secondary: 0x006aa7,
      number: 0x006aa7,
      womenRank: 30,
    },
  ]
  const out: TeamDefinition[] = []
  for (const category of ['men', 'women'] as const) {
    const ranked = nations
      .map((n) => ({ n, rank: category === 'men' ? n.menRank : n.womenRank }))
      .filter((e): e is { n: (typeof nations)[number]; rank: number } => e.rank !== undefined)
      .sort((a, b) => a.rank - b.rank)
    for (const { n, rank } of ranked) {
      const suffix = category === 'men' ? 'M' : 'W'
      out.push({
        id: `${n.code}-${suffix}`,
        category,
        nation: n.code,
        name: category === 'men' ? n.name : `${n.name} (women)`,
        nameFi: category === 'men' ? n.nameFi : `${n.nameFi} (naiset)`,
        shortName: n.code,
        primaryColor: n.primary,
        secondaryColor: n.secondary,
        numberColor: n.number,
        quality: qualityForRank(category, rank),
        rank,
        ...(NATION_TACTICS[n.code] ? { tactics: NATION_TACTICS[n.code] } : {}),
      })
    }
  }
  return out
}

/** Display name in the current UI language. */
export function teamDisplayName(t: TeamDefinition, lang: 'fi' | 'en'): string {
  return lang === 'fi' && t.nameFi ? t.nameFi : t.name
}

/** Starting five in squad order: GK, Fixo, left Ala, right Ala, Pivot. */
export const STARTING_ROLES: PlayerRole[] = ['GK', 'FIXO', 'ALA_L', 'ALA_R', 'PIVOT']
export const STARTING_NUMBERS = [1, 4, 7, 11, 9]
/** Substitutes (7.5): a spare keeper and eight outfield players (the Laws allow up to nine). */
export const BENCH_ROLES: PlayerRole[] = [
  'GK',
  'FIXO',
  'ALA_L',
  'ALA_R',
  'PIVOT',
  'FIXO',
  'ALA_L',
  'ALA_R',
  'PIVOT',
]
export const BENCH_NUMBERS = [12, 5, 8, 10, 14, 3, 6, 13, 15]
