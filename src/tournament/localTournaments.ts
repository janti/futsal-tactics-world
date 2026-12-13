import { FORMATS, COMPETITION_IDS, type CompetitionId } from './formats'
import { teamById } from './tournament'

/**
 * Optional local tournament draws (participants and groups). Official participant lists and draws must
 * never enter version control: they live in the git-ignored `src/data/local/tournaments.json` (format in
 * `tournaments.example.json`, which uses fictional groupings). Without the file every mode draws its
 * groups at random.
 */
export interface LocalTournamentPreset {
  /** Stable id, unique in the file. */
  id: string
  competition: CompetitionId
  /** Shown in the setup screen, e.g. "Euro 2027 (local)". */
  name: string
  /** Team ids per group (`ESP-W`, `POR-W`...), as many groups as the competition's format has. */
  groups: string[][]
}

export interface LocalTournamentFile {
  source?: string
  tournaments: unknown[]
}

/** Keep the presets that fit: a known competition, its group count, known teams of its category. */
export function parsePresets(files: readonly unknown[]): LocalTournamentPreset[] {
  const out: LocalTournamentPreset[] = []
  for (const file of files) {
    const list = (file as Partial<LocalTournamentFile> | null)?.tournaments
    if (!Array.isArray(list)) continue
    for (const raw of list) {
      const p = raw as Partial<LocalTournamentPreset> | null
      if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue
      if (!COMPETITION_IDS.includes(p.competition as CompetitionId) || !Array.isArray(p.groups)) continue
      const format = FORMATS[p.competition as CompetitionId]
      if (p.groups.length !== format.groups) continue
      const seen = new Set<string>()
      const groups = p.groups.map((g) =>
        (Array.isArray(g) ? g : []).filter((id): id is string => {
          if (typeof id !== 'string' || seen.has(id) || teamById(id)?.category !== format.category)
            return false
          seen.add(id)
          return true
        }),
      )
      out.push({ id: p.id, competition: p.competition as CompetitionId, name: p.name, groups })
    }
  }
  return out
}

function loadFiles(): unknown[] {
  const modules = import.meta.glob<{ default: unknown }>('../data/local/tournaments*.json', { eager: true })
  return Object.entries(modules)
    .filter(([path]) => !path.endsWith('.example.json'))
    .map(([, m]) => m.default)
}

/** Like local rosters: read by the dev server only, or a private build with VITE_LOCAL_ROSTERS=1. */
const PRESETS: LocalTournamentPreset[] =
  import.meta.env.DEV || import.meta.env.VITE_LOCAL_ROSTERS === '1' ? parsePresets(loadFiles()) : []

export function localPresets(competition: CompetitionId): LocalTournamentPreset[] {
  return PRESETS.filter((p) => p.competition === competition)
}
