/**
 * Flying goalkeeper (5 v 4): while the team has the ball the own keeper goes up as a fifth outfield
 * player; on a loss he sprints back to his goal (the normal keeper behaviour does that).
 *
 * The shape is a 3-2 (the user, 2026-12-07; redrawn 2026-12-23, the user: "the top two are in the
 * corners, the base and the wings make a V"): the base deepest in the middle, the two wings lower and
 * wide (the V), the two front men in the corners by the goal line; the ball goes round the V and the
 * corners looking for a way in. The keeper is the left wing of the V (the 2026-12-07 decision: on the
 * left, away from the middle, and in the opponents' half his second-possession rule does not bind him).
 * Spots in metres, `x` towards the attacker's right, `out` from the opponents' goal line.
 *
 * Or a 2-1-2 (the "dice", 2026-12-23): the keeper and one man back, one man in the middle between the
 * lines, two low and wide towards the corners. Sources and the defending side: TACTICS_DESIGN.md, "Power play (5 v 4 and 4 v 5)".
 */
import { dist, type Vec2 } from '../../core/math/vec2'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import { officialTime } from '../../simulation/MatchRules'
import { COURT } from '../../simulation/SimulationConfig'
import type { PowerPlayShape } from '../../simulation/Tactics'
import type { RotationTeamState } from './rotationState'

export const FLYING_KEEPER = {
  /** `trailing`: behind in the second half with at most this many official minutes left. */
  trailingMinutes: 5,
  /** The keeper: the left wing of the V. */
  keeper: { x: -7, out: 10 },
  /** The outfield men: the base and the right wing of the V, the two in the corners (the last two). */
  slots: [
    { x: 0, out: 14 },
    { x: 7, out: 10 },
    { x: -8.3, out: 1.8 },
    { x: 8.3, out: 1.8 },
  ],
  /** The 2-1-2: the keeper back left, one man back right, one in the middle, two low out wide. */
  dice: {
    keeper: { x: -5, out: 13 },
    slots: [
      { x: 5, out: 13 },
      { x: 0, out: 8.5 },
      { x: -7.5, out: 3 },
      { x: 7.5, out: 3 },
    ],
  },
  /**
   * The keeper on the ball in his own half (the user, 2026-12-08: everybody had gone up and nobody took
   * the throw): two men come short to the sides for it (`from`: m from the own goal line), the other two
   * wait up in the corners; once an outfield man has it, the 3-2.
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

/**
 * The team's 5 v 4 shape. Its setting; a computer team without one plays the 2-1-2 against a diamond
 * and the 3-2 against a box, and against an `auto` zone one or the other by possession (deterministic).
 */
export function powerPlayShape(state: MatchState, team: TeamId): PowerPlayShape {
  const set = state.teams[team].tactics.powerPlayShape
  if (set) return set
  if (team === state.humanTeam) return '3-2'
  const other = state.teams[team === 0 ? 1 : 0].tactics.powerPlayDefence ?? 'auto'
  if (other === 'diamond') return '2-1-2'
  if (other === 'box') return '3-2'
  return state.possessionSinceTick % 2 === 0 ? '3-2' : '2-1-2'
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
  const shape = powerPlayShape(state, p.team) === '2-1-2' ? FLYING_KEEPER.dice : FLYING_KEEPER
  if (p.role === 'GK') return spot(state, p.team, shape.keeper)
  if (state.ball.ownerId === p.id) return null
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  const dir = state.teams[p.team].attackDir
  const keeperBall = owner !== null && owner.team === p.team && owner.role === 'GK' && owner.pos.y * dir < 0
  const slots = keeperBall
    ? [
        ...FLYING_KEEPER.buildUp.map((b) => ({ x: b.x * dir, y: dir * (b.from - COURT.halfLength) })),
        spot(state, p.team, shape.slots[2]),
        spot(state, p.team, shape.slots[3]),
      ]
    : shape.slots.map((s) => spot(state, p.team, s))
  // The ball in a corner (3-2): the base comes across to the ball side for the third-man ball.
  if (
    !keeperBall &&
    owner &&
    owner.team === p.team &&
    shape === FLYING_KEEPER &&
    inCorner(state, p.team, owner.pos)
  ) {
    const side = Math.sign(owner.pos.x) * dir
    slots[0] = spot(state, p.team, { x: side * PP_CIRCULATION.baseX, out: PP_CIRCULATION.baseOut })
  }
  // The ball in a corner once it has been round (the user, 2026-12-23: goals from the back-post move):
  // the man low on the far side goes in behind the block's weak side to the back post, for the ball
  // across first time (carrier.ts backPostOption). Both shapes.
  if (
    !keeperBall &&
    owner &&
    owner.team === p.team &&
    owner.role !== 'GK' &&
    inCorner(state, p.team, owner.pos)
  ) {
    const circ = powerPlayCirculation(state, owner)
    if (circ?.done) {
      const side = Math.sign(owner.pos.x) * dir
      const far = [2, 3].find((i) => Math.sign(shape.slots[i]!.x) !== side)!
      slots[far] = spot(state, p.team, {
        x: -side * PP_CIRCULATION.backPostX,
        out: PP_CIRCULATION.backPostOut,
      })
    }
  }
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

/**
 * 5 v 4 circulation (the user, 2026-12-23: "the ball has to go through every player before a goal; in
 * the corners the pass to the third man"): no shot until all five on the court (the keeper too) have
 * had the ball in this possession, except a tap-in (within `close` m of goal) or once the circulation
 * has gone on `maxTime` s (no breakaway or dribble finish from further out either). A pass to a man
 * who has not had it yet is preferred (`fresh`), and a pass to such a man along an open lane is an
 * option of its own (`freshPass`, so the keeper on the V's wing is found too). No dribbles in the 5 v 4
 * (none through the block). A man in a corner (`cornerX` m or more off the middle, within `cornerOut`
 * m of the goal line) does not play it back to the man who gave it to him (`back`): the pass goes on to
 * a third man, and the base comes across to the ball side (`baseX`, `baseOut`) to be that man on the
 * diagonal.
 */
export const PP_CIRCULATION = {
  close: 4,
  maxTime: 25,
  fresh: 0.12,
  /** A pass along an open lane to a man who has not had it yet (an option of its own). */
  freshPass: 0.82,
  back: 0.3,
  cornerX: 5.5,
  cornerOut: 6,
  baseX: 3.5,
  baseOut: 11.5,
  /** Passes in the possession before the circle is done (with all five on it; the user: more passes). */
  minPasses: 10,
  /**
   * The back-post run off the corner, once the circle is done: in to the far post close to the line,
   * outside the post, for the ball across the goal mouth on the floor (carrier.ts ppBackPost).
   */
  backPostX: 2.1,
  backPostOut: 0.7,
  /** The ball across to him: no defender within this many metres of its line (they may still cut it). */
  backPostLane: 0.6,
  /** He is this close to the spot or closer when the ball goes (on his way in). */
  backPostRun: 8,
} as const

/** Keeps the team's 5 v 4 circulation (once per tick, from updateRotations). */
export function updatePowerPlay(state: MatchState, team: TeamId, rt: RotationTeamState): void {
  // (A kick-in on the way keeps the count; losing the ball or the keeper coming back ends it.)
  if (state.possessionTeam !== team || !flyingKeeperMode(state, team)) {
    rt.power = null
    return
  }
  if (state.phase !== 'play') return
  if (!rt.power) rt.power = { since: state.time, touched: [], lastOwner: -1, passer: -1, passes: 0 }
  const c = rt.power
  const id = state.ball.ownerId
  if (id === null || id === c.lastOwner || state.players[id]!.team !== team) return
  if (c.lastOwner >= 0) c.passes++
  c.passer = c.lastOwner
  c.lastOwner = id
  if (!c.touched.includes(id)) c.touched.push(id)
}

/** The 5 v 4 circulation as `p` (on the ball) sees it, or null outside a 5 v 4 attack. */
export function powerPlayCirculation(
  state: MatchState,
  p: PlayerState,
): { done: boolean; touched: readonly number[]; passer: number; corner: boolean } | null {
  const c = state.rotationTeam[p.team].power
  if (!c || !flyingAttack(state, p.team)) return null
  const men = state.players.filter((q) => q.team === p.team && !q.offCourt).length
  const done =
    (c.touched.length >= men && c.passes >= PP_CIRCULATION.minPasses) ||
    state.time - c.since > PP_CIRCULATION.maxTime
  return { done, touched: c.touched, passer: c.passer, corner: inCorner(state, p.team, p.pos) }
}

/** `at` is in a corner of the opponents' end (for `team` attacking). */
export function inCorner(state: MatchState, team: TeamId, at: Vec2): boolean {
  const out = COURT.halfLength - at.y * state.teams[team].attackDir
  return Math.abs(at.x) >= PP_CIRCULATION.cornerX && out < PP_CIRCULATION.cornerOut
}
