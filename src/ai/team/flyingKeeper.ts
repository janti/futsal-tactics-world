/**
 * Flying goalkeeper (5 v 4): while the team has the ball the own keeper goes up as a fifth outfield
 * player; on a loss he sprints back to his goal (the normal keeper behaviour does that).
 *
 * The shape is a 3-2 (the user, 2026-12-07): the keeper at the bottom on the left (the safe ball back
 * stays away from the middle, and in the opponents' half the keeper's second-possession rule does not
 * bind him), the other two of the back three in the middle and on the right, two men up by the posts.
 * Spots in metres, `x` towards the attacker's right, `out` from the opponents' goal line.
 */
import { dist, type Vec2 } from '../../core/math/vec2'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import { officialTime } from '../../simulation/MatchRules'
import { COURT } from '../../simulation/SimulationConfig'

export const FLYING_KEEPER = {
  /** `trailing`: behind in the second half with at most this many official minutes left. */
  trailingMinutes: 5,
  keeper: { x: -6.5, out: 14 },
  /** The outfield men: middle and right of the back three, two up by the posts. */
  slots: [
    { x: 0, out: 13 },
    { x: 6.5, out: 12 },
    { x: -2.8, out: 6.5 },
    { x: 2.8, out: 6.5 },
  ],
  /**
   * The keeper on the ball in his own half (the user, 2026-12-08: everybody had gone up and nobody took
   * the throw): two men come short to the sides for it (`from`: m from the own goal line), the other two
   * wait up by the posts; once an outfield man has it, the 3-2.
   */
  buildUp: [
    { x: -6, from: 9 },
    { x: 6, from: 9 },
  ],
} as const

/** The team plays with a flying keeper right now (setting, score, clock), whoever has the ball. */
export function flyingKeeperMode(state: MatchState, team: TeamId): boolean {
  const set = state.teams[team].tactics.flyingKeeper ?? 'off'
  // (A computer team with no setting uses it when behind at the end.)
  const mode = set === 'off' && team !== state.humanTeam && !state.drill ? 'trailing' : set
  if (mode === 'always') return true
  if (mode === 'off') return false
  const other = team === 0 ? 1 : 0
  if (state.half !== 2 || state.score[team] >= state.score[other]) return false
  return officialTime(state.clock, state.rules.halfLength) <= FLYING_KEEPER.trailingMinutes * 60
}

/** The team is in a 5 v 4 attack now: flying keeper on and the ball ours in play. */
export function flyingAttack(state: MatchState, team: TeamId): boolean {
  return state.phase === 'play' && state.possessionTeam === team && flyingKeeperMode(state, team)
}

/** `p` is a keeper up the court as an outfield player. */
export function isFlyingKeeper(state: MatchState, p: PlayerState): boolean {
  return p.role === 'GK' && flyingAttack(state, p.team)
}

/** A spot of the 3-2 in world coordinates for `team`. */
function spot(state: MatchState, team: TeamId, s: { x: number; out: number }): Vec2 {
  const dir = state.teams[team].attackDir
  // (Facing +y the attacker's right is +x; facing -y it is -x.)
  return { x: s.x * dir, y: dir * (COURT.halfLength - s.out) }
}

/** This player's spot in the 5 v 4 shape, or null when the team is not in one. */
export function flyingShapeSpot(state: MatchState, p: PlayerState): Vec2 | null {
  if (!flyingAttack(state, p.team) || p.offCourt) return null
  if (p.role === 'GK') return spot(state, p.team, FLYING_KEEPER.keeper)
  if (state.ball.ownerId === p.id) return null
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  const dir = state.teams[p.team].attackDir
  const keeperBall = owner !== null && owner.team === p.team && owner.role === 'GK' && owner.pos.y * dir < 0
  const slots = keeperBall
    ? [
        ...FLYING_KEEPER.buildUp.map((b) => ({ x: b.x * dir, y: dir * (b.from - COURT.halfLength) })),
        spot(state, p.team, FLYING_KEEPER.slots[2]),
        spot(state, p.team, FLYING_KEEPER.slots[3]),
      ]
    : FLYING_KEEPER.slots.map((s) => spot(state, p.team, s))
  // The outfield men without the ball, each to a slot: the assignment with the least walking (the
  // carrier keeps the slot nearest to him free).
  const free = owner && owner.team === p.team && owner.role !== 'GK' ? nearestIndex(slots, owner.pos) : -1
  const open = slots.map((_, i) => i).filter((i) => i !== free)
  const men = state.players.filter(
    (q) => q.team === p.team && q.role !== 'GK' && !q.offCourt && q.id !== state.ball.ownerId,
  )
  let best: number[] = []
  let bestCost = Infinity
  const rec = (i: number, used: number[], cost: number) => {
    if (cost >= bestCost) return
    if (i === men.length) {
      bestCost = cost
      best = [...used]
      return
    }
    for (const k of open) {
      if (used.includes(k)) continue
      used.push(k)
      rec(i + 1, used, cost + dist(men[i]!.pos, slots[k]!))
      used.pop()
    }
  }
  rec(0, [], 0)
  const k = best[men.findIndex((q) => q.id === p.id)]
  return k !== undefined ? slots[k]! : null
}

function nearestIndex(points: Vec2[], at: Vec2): number {
  let best = 0
  for (let i = 1; i < points.length; i++) if (dist(points[i]!, at) < dist(points[best]!, at)) best = i
  return best
}
