import type { MatchState, PlayerState, SubstitutionOrder, TeamId } from '../../simulation/MatchState'
import { SUBSTITUTION, fatigue, isRed } from '../../simulation/SimulationConfig'
import { type Lineup, lineupSpot, nextLine, pairPartners } from './lineups'

export interface QuickSubPair {
  outId: number
  inProfileId: number
}

/** Substitutions offered whenever the human team has the ball at a stoppage: tired players, the whole line. */
export interface QuickSubOffer {
  suggested: QuickSubPair[]
  /** All the outfield players for the freshest substitutes. */
  line: QuickSubPair[]
}

/** How fresh a player plays (`fatigue` of both meters), then his overall stamina: for picking substitutes. */
const fitness = (x: { stamina: number; shift: number }) => fatigue(x.stamina, x.shift) + x.stamina * 0.01

/**
 * The team has the ball: its own restart until the ball is played (kick-in, corner, kick-off, free
 * kick, goal clearance; not a penalty or DFKSAF), or in open play a player of the team on the ball
 * (the keeper's hands included: his four seconds keep running) or a pass between them. A player on
 * the ball goes off once he has played it. Also while the opponents celebrate a goal against the team
 * (it kicks off next; the sim carries out substitutions in the goal phase).
 */
export function ownBallStoppage(s: MatchState, team: TeamId): boolean {
  const r = s.restart
  // (A time-out: both teams may change, whoever called it.)
  if (s.timeouts.active) return true
  // (Open until the kick: the walk to the ball and the four seconds give the human time to choose. Once
  // the taker is at the ball he stays for the kick and goes off after it.)
  if (s.phase === 'restart') return !!r && r.team === team && !r.kick
  if (s.phase === 'goal') return s.goals.length > 0 && s.goals[s.goals.length - 1]!.team !== team
  if (s.phase !== 'play') return false
  const ours = (id: number | null) => id !== null && s.players[id]!.team === team
  return s.ball.ownerId !== null
    ? ours(s.ball.ownerId)
    : s.ball.mode === 'free' && ours(s.ball.intendedReceiverId)
}

/**
 * What to offer whenever the team has the ball at a stoppage (`ownBallStoppage`): the players with
 * either stamina meter red (with nobody red, the most tired one if a clearly fresher substitute is on
 * the bench), and always the whole line. Substitutes go freshest first, a player of the same position
 * preferred. With the human's line-up (`lineup`) a tired player is replaced by his pair (the next
 * line's player in his column; the freshest substitute only when no partner can come on) and the line
 * change brings on the next line as a whole (its players already on the court stay on).
 */
export function quickSubOffer(
  s: MatchState,
  team: TeamId,
  pending: readonly SubstitutionOrder[] = [],
  lineup?: Lineup,
): QuickSubOffer | null {
  if (!ownBallStoppage(s, team)) return null
  const orders = [...s.substitutions, ...pending]
  const court = s.players.filter(
    (p) => p.team === team && p.role !== 'GK' && !p.offCourt && !orders.some((o) => o.outId === p.id),
  )
  const bench = s.bench[team]
    .filter((e) => e.profile.position !== 'GK' && !orders.some((o) => o.inProfileId === e.profile.id))
    .sort((a, b) => fitness(b) - fitness(a))
  const pair = (players: PlayerState[], gain: number): QuickSubPair[] => {
    const left = [...bench]
    const out: QuickSubPair[] = []
    for (const p of [...players].sort((a, b) => fitness(a) - fitness(b))) {
      const fit = left.filter((e) => gain <= 0 || fitness(e) >= fitness(p) + gain)
      const partner = lineup
        ? pairPartners(lineup, p.profile.id)
            .map((id) => fit.find((e) => e.profile.id === id))
            .find((e) => e !== undefined)
        : undefined
      const e = partner ?? fit.find((x) => x.profile.position === p.role) ?? fit[0]
      if (!e) continue
      left.splice(left.indexOf(e), 1)
      out.push({ outId: p.id, inProfileId: e.profile.id })
    }
    return out
  }
  const red = court.filter((p) => isRed(p.stamina, p.shift))
  let suggested = pair(red, SUBSTITUTION.suggestGain)
  if (!red.length) suggested = pair(court, SUBSTITUTION.suggestGain).slice(0, 1)
  if (lineup) {
    const line = lineChange(lineup, court, bench)
    if (!suggested.length && !line.length) return null
    return { suggested, line }
  }
  const line = court.length >= 2 ? pair(court, 0) : []
  const fullLine = line.length === court.length && line.length >= 2
  if (!suggested.length && !fullLine) return null
  return { suggested, line: fullLine ? line : [] }
}

/**
 * The next line on as a whole: the court players not in it go off, each for the new line's player in
 * his column if he can come on, the rest in slot order. Nothing when a man going off has nobody.
 */
function lineChange(
  lineup: Lineup,
  court: readonly PlayerState[],
  bench: readonly { profile: { id: number } }[],
): QuickSubPair[] {
  const target =
    lineup.lines[
      nextLine(
        lineup,
        court.map((p) => p.profile.id),
      )
    ]!
  const out = court.filter((p) => !target.includes(p.profile.id))
  const comeIn = target.filter((id) => bench.some((e) => e.profile.id === id))
  if (!out.length || comeIn.length < out.length) return []
  const pairs: QuickSubPair[] = []
  const rest: PlayerState[] = []
  for (const p of out) {
    const slot = lineupSpot(lineup, p.profile.id)?.slot
    const id = slot === undefined ? undefined : target[slot]
    if (id !== undefined && comeIn.includes(id)) {
      comeIn.splice(comeIn.indexOf(id), 1)
      pairs.push({ outId: p.id, inProfileId: id })
    } else rest.push(p)
  }
  for (const p of rest) pairs.push({ outId: p.id, inProfileId: comeIn.shift()! })
  return pairs
}
