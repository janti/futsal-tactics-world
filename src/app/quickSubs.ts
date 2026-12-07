import type { MatchState, PlayerState, SubstitutionOrder, TeamId } from '../simulation/MatchState'
import { SUBSTITUTION } from '../simulation/SimulationConfig'

export interface QuickSubPair {
  outId: number
  inProfileId: number
}

/** Substitutions offered at the human team's own restart: the tired players, and the whole line. */
export interface QuickSubOffer {
  suggested: QuickSubPair[]
  /** Kick-in or corner only: all four outfield players for the freshest substitutes. */
  line: QuickSubPair[]
}

/**
 * What to offer at a stoppage (the team's own restart, before the taker is at the ball): mainly at a
 * kick-in or a corner, at a free kick or goal clearance only for clearly tired players. Substitutes go
 * freshest first, a player of the same position preferred.
 */
export function quickSubOffer(
  s: MatchState,
  team: TeamId,
  pending: readonly SubstitutionOrder[] = [],
): QuickSubOffer | null {
  const r = s.restart
  if (s.phase !== 'restart' || !r || r.team !== team || r.ready || r.kick || r.type === 'kickoff') return null
  const main = r.type === 'kickIn' || r.type === 'corner'
  const orders = [...s.substitutions, ...pending]
  const court = s.players.filter(
    (p) => p.team === team && p.role !== 'GK' && !p.offCourt && !orders.some((o) => o.outId === p.id),
  )
  const bench = s.bench[team]
    .filter((e) => e.profile.position !== 'GK' && !orders.some((o) => o.inProfileId === e.profile.id))
    .sort((a, b) => b.stamina - a.stamina)
  const pair = (players: PlayerState[], need: number): QuickSubPair[] => {
    const left = [...bench]
    const out: QuickSubPair[] = []
    for (const p of [...players].sort((a, b) => a.stamina - b.stamina)) {
      const fit = left.filter((e) => e.stamina >= need + (need > 0 ? p.stamina : 0))
      const e = fit.find((x) => x.profile.position === p.role) ?? fit[0]
      if (!e) continue
      left.splice(left.indexOf(e), 1)
      out.push({ outId: p.id, inProfileId: e.profile.id })
    }
    return out
  }
  const limit = main ? SUBSTITUTION.suggestKickIn : SUBSTITUTION.suggestOther
  const suggested = pair(
    court.filter((p) => p.stamina < limit),
    SUBSTITUTION.suggestGain,
  )
  const tired = court.reduce((a, p) => a + p.stamina, 0) / Math.max(1, court.length) < SUBSTITUTION.lineBelow
  const line = main && tired && court.length >= 2 ? pair(court, 0) : []
  const fullLine = line.length === court.length && line.length >= 2
  if (!suggested.length && !fullLine) return null
  return { suggested, line: fullLine ? line : [] }
}
