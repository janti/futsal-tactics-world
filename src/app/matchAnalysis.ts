import { officialTime } from '../simulation/MatchRules'
import type { MatchEvent } from '../simulation/Events'
import type { MatchState, TeamId } from '../simulation/MatchState'
import { COURT } from '../simulation/SimulationConfig'

/**
 * Match analysis for the coach (M8c): every shot with its expected goals, who passed to whom and where
 * each man played on average, and possession per 5-minute period. Collected from the match events and
 * the state after each tick, outside the simulation (it never reads any of it).
 *
 * Positions are team-relative: `d` metres from the goal the team attacks (0 = its goal line), `x` across
 * (+ to the right as the team attacks: world x = -attackDir * x, as in coords.ts).
 */
export interface ShotRecord {
  team: TeamId
  d: number
  x: number
  /** Expected goals 0..1. */
  xg: number
  result: 'goal' | 'saved' | 'missed'
  /** Shirt number of the shooter. */
  number: number
}

export interface NetworkNode {
  profileId: number
  number: number
  name: string
  /** Average spot while on the court (team-relative). */
  d: number
  x: number
  /** Passes completed by him. */
  passes: number
}

export interface NetworkLink {
  from: number
  to: number
  /** Completed passes between the two, both ways. */
  count: number
}

export interface MatchAnalysis {
  shots: ShotRecord[]
  xg: [number, number]
  network: [{ nodes: NetworkNode[]; links: NetworkLink[] }, { nodes: NetworkNode[]; links: NetworkLink[] }]
  /** Possession share of team 0 per 5-minute period of the official clock (null: not played yet). */
  possession: (number | null)[]
}

/** Expected goals of a shot from `d` metres out and `x` across (a simple model: distance and angle). */
export function expectedGoals(d: number, x: number): number {
  const dist = Math.hypot(d, x)
  const angle = Math.atan2(Math.abs(x), Math.max(0.1, d))
  const v = 0.75 * Math.exp(-0.15 * dist) * (0.35 + 0.65 * Math.cos(angle))
  return Math.min(0.75, Math.max(0.01, v))
}

/** Possession periods: two halves of four 5-minute periods (official 20-minute halves). */
export const POSSESSION_PERIODS = 8
const PERIOD_SECONDS = 300
/** Average spots are sampled this often (ticks). */
const SAMPLE_EVERY = 30

export class MatchAnalysisRecorder {
  private readonly shots: ShotRecord[] = []
  private pending: ShotRecord | null = null
  private readonly links = [new Map<string, number>(), new Map<string, number>()]
  private readonly passes = new Map<number, number>()
  private readonly spots = new Map<
    number,
    { team: TeamId; d: number; x: number; n: number; number: number; name: string }
  >()
  private readonly possession = Array.from({ length: POSSESSION_PERIODS }, () => [0, 0])

  /** After each tick: possession and (every half second) the court players' spots. */
  tick(s: MatchState): void {
    if (s.phase !== 'play') return
    const elapsed = officialTime(s.rules.halfLength - s.clock, s.rules.halfLength)
    const period = (s.half - 1) * 4 + Math.min(3, Math.max(0, Math.floor(elapsed / PERIOD_SECONDS)))
    if (s.possessionTeam !== null) this.possession[period]![s.possessionTeam]!++
    if (s.tick % SAMPLE_EVERY !== 0) return
    for (const p of s.players) {
      if (p.role === 'GK' || p.sentOff) continue
      const dir = s.teams[p.team].attackDir
      const spot = this.spots.get(p.profile.id) ?? {
        team: p.team,
        d: 0,
        x: 0,
        n: 0,
        number: p.profile.shirtNumber,
        name: p.profile.lastName,
      }
      spot.d += COURT.halfLength - dir * p.pos.y
      spot.x -= dir * p.pos.x
      spot.n++
      this.spots.set(p.profile.id, spot)
    }
  }

  /** The tick's events, with the state they left. */
  events(events: readonly MatchEvent[], s: MatchState): void {
    for (const e of events) {
      if (e.type === 'ShotTaken') {
        this.settle('missed')
        const p = s.players[e.playerId]!
        const dir = s.teams[p.team].attackDir
        const d = COURT.halfLength - dir * p.pos.y
        const x = -dir * p.pos.x
        this.pending = {
          team: p.team,
          d,
          x,
          xg: expectedGoals(d, x),
          result: 'missed',
          number: p.profile.shirtNumber,
        }
      } else if (e.type === 'GoalScored') {
        if (this.pending?.team === e.team) this.settle('goal')
      } else if (e.type === 'Save') {
        this.settle('saved')
      } else if (e.type === 'BallOut' || (e.type === 'PossessionChanged' && e.team !== this.pending?.team)) {
        this.settle('missed')
      } else if (e.type === 'PassCompleted') {
        const from = s.players[e.playerId]!
        const to = s.players[e.receiverId]!
        if (from.team !== to.team) continue
        const a = Math.min(from.profile.id, to.profile.id)
        const b = Math.max(from.profile.id, to.profile.id)
        const key = `${a}:${b}`
        const m = this.links[from.team]!
        m.set(key, (m.get(key) ?? 0) + 1)
        this.passes.set(from.profile.id, (this.passes.get(from.profile.id) ?? 0) + 1)
      }
    }
  }

  private settle(result: ShotRecord['result']): void {
    if (!this.pending) return
    this.pending.result = result
    this.shots.push(this.pending)
    this.pending = null
  }

  /** The analysis so far (a shot still in flight is left out). */
  result(): MatchAnalysis {
    const xg: [number, number] = [0, 0]
    for (const sh of this.shots) xg[sh.team] += sh.xg
    const network = ([0, 1] as const).map((team) => {
      const nodes: NetworkNode[] = []
      for (const [profileId, sp] of this.spots) {
        if (sp.team !== team || sp.n < 4) continue
        nodes.push({
          profileId,
          number: sp.number,
          name: sp.name,
          d: sp.d / sp.n,
          x: sp.x / sp.n,
          passes: this.passes.get(profileId) ?? 0,
        })
      }
      const links: NetworkLink[] = []
      for (const [key, count] of this.links[team]!) {
        const [from, to] = key.split(':').map(Number) as [number, number]
        links.push({ from, to, count })
      }
      return { nodes, links }
    }) as MatchAnalysis['network']
    const possession = this.possession.map(([a, b]) => (a! + b! > 0 ? a! / (a! + b!) : null))
    return {
      shots: this.shots.map((sh) => ({ ...sh })),
      xg: [Math.round(xg[0] * 100) / 100, Math.round(xg[1] * 100) / 100],
      network,
      possession,
    }
  }
}
