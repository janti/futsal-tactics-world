/**
 * Defending a power play (4 v 5 against a flying keeper, the user 2026-12-23): a zone of four instead of
 * man marking. Redrawn the same day (the user: "the defending team COVERS THE CENTRE, the ball does not
 * come into the middle"; then "the four close the centre properly"): a tight block in front of goal,
 * nobody more than about 3.3 m off the middle; the ball goes round the outside (their V and the
 * corners) and is let go round. FIFA Training Centre (mid
 * block): a compact block closing the gaps between the lines protects the central channel and steers
 * the play wide. Sources: TACTICS_DESIGN.md, "Power play (5 v 4 and 4 v 5)".
 *
 * - `diamond` 1-2-1: the top man 7-9 m out in front of their base, the two side men either side of
 *   the middle (x 2.6, 5.5 m), the last man in front of goal. The ball on a wing: the side man there steps to
 *   the inside of it (the shot and the ball inside shut), the far man tucks into the middle. The ball in
 *   a corner: near post, the top man drops to the penalty spot (the cut-back), the last man the far post.
 * - `box` 2-2: two in front at 7-8.5 m, two behind at 3.6 m, narrow; the answer to a 2-1-2, whose middle
 *   man is inside it. Wing and corner as above: the ball-side front man inside the wing, the other in the
 *   middle; near post and far post behind.
 * The block moves with the ball as it goes (towards the man a pass is meant for). Only a carrier inside
 * the central channel near goal, or close in anywhere, is pressed (`PP_DEFENCE`); the keeper, the V and
 * the corners are left with the ball. Spots: `x` world, `out` m from our goal line.
 */
import { clamp, lerp } from '../../core/math/scalar'
import { addScaled, dist, normalize, sub, type Vec2 } from '../../core/math/vec2'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import { COURT } from '../../simulation/SimulationConfig'
import { flyingAttack, powerPlayShape } from './flyingKeeper'

export const PP_DEFENCE = {
  /** The top (front) men never further out than this (m from our goal line). */
  top: 9,
  /** The central channel: within `channel` m of the middle and `press` m of our goal the carrier is pressed. */
  channel: 4.5,
  press: 11,
  /** A carrier in the channel within `drive` m of our goal line: the block closes on him (closeTheDrive). */
  drive: 13.5,
  engage: 1,
  narrow: 1.7,
  /** Anywhere this close to our goal the carrier is pressed too. */
  close: 6.5,
  /** The ball counts as wide from `wideFrom` m off the middle, fully on the wing at `wideFrom + wideOver`. */
  wideFrom: 2,
  wideOver: 3.5,
  /** The ball out wide within this many m of our goal line is in the corner (fully at `corner - 3`). */
  corner: 7,
  /** A man of theirs this close to our goal on the far side: the far-post defender goes goal-side of him. */
  backPost: 7,
} as const

/** The team defends a 4 v 5 now: the opponents attack with their keeper up. */
export function defendingPowerPlay(state: MatchState, team: TeamId): boolean {
  return flyingAttack(state, team === 0 ? 1 : 0)
}

/** The zone the team plays now: its setting; `auto` the box against a 2-1-2, else the diamond. */
export function powerPlayZone(state: MatchState, team: TeamId): 'diamond' | 'box' {
  const set = state.teams[team].tactics.powerPlayDefence ?? 'auto'
  if (set !== 'auto') return set
  return powerPlayShape(state, team === 0 ? 1 : 0) === '2-1-2' ? 'box' : 'diamond'
}

/** Where the shape reads the ball: the ball, or the man a pass of theirs is going to. */
function ballRef(state: MatchState, team: TeamId): Vec2 {
  const b = state.ball
  if (b.ownerId === null && b.intendedReceiverId !== null) {
    const r = state.players[b.intendedReceiverId]!
    if (r.team !== team) return r.pos
  }
  return b.pos
}

type Spot = [x: number, out: number]

/** The four spots of the zone for the ball now (priority order: the first ones kept a man short). */
export function powerPlaySpots(state: MatchState, team: TeamId): Vec2[] {
  return closeTheDrive(state, team, zoneSpots(state, team))
}

/**
 * A carrier driving at the middle of the block (the user, 2026-12-23: "nobody dribbles through the shape
 * from the middle to score, not even in the Lab"): inside the central channel within `drive` m of our
 * goal line, the front man of the block (the diamond's top, the box's ball-side front man) steps in a
 * metre goal-side of him, the two beside him narrow behind him (`narrow` m off the ball's line) and the
 * back man(men) hold the goal line of the shape; the rest of the shape stays.
 */
function closeTheDrive(state: MatchState, team: TeamId, spots: Vec2[]): Vec2[] {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team === team) return spots
  const dir = state.teams[team].attackDir
  const ownGoal = { x: 0, y: -dir * COURT.halfLength }
  const bo = owner.pos.y * dir + COURT.halfLength
  if (Math.abs(owner.pos.x) >= PP_DEFENCE.channel || bo >= PP_DEFENCE.drive) return spots
  const at = (x: number, out: number): Vec2 => ({ x, y: dir * (Math.max(out, 1.5) - COURT.halfLength) })
  const bx = owner.pos.x
  const s = Math.abs(bx) < 0.5 ? 1 : Math.sign(bx)
  const engage = addScaled(owner.pos, normalize(sub(ownGoal, owner.pos)), PP_DEFENCE.engage)
  const behind = clamp(bo - 3, 3.8, 8)
  const n = PP_DEFENCE.narrow
  const out = [...spots]
  if (powerPlayZone(state, team) === 'diamond') {
    out[0] = engage
    out[2] = at(bx * 0.4 + s * n, behind)
    out[3] = at(bx * 0.4 - s * n, behind)
    out[1] = at(bx * 0.15, 3.2)
  } else {
    // (The box: the other front man straight behind him on the carrier's line, the back pair close.)
    out[0] = engage
    out[1] = at(bx * 0.6, behind)
    out[2] = at(bx * 0.2 + s * n * 0.75, 3.2)
    out[3] = at(bx * 0.2 - s * n * 0.75, 3.2)
  }
  return out
}

function zoneSpots(state: MatchState, team: TeamId): Vec2[] {
  const dir = state.teams[team].attackDir
  const ref = ballRef(state, team)
  const bx = ref.x
  const bo = ref.y * dir + COURT.halfLength
  const s = Math.abs(bx) < 0.5 ? 1 : Math.sign(bx)
  // How far on the wing (0 middle, 1 wing) and, on the wing, how far down in the corner.
  const w = clamp((Math.abs(bx) - PP_DEFENCE.wideFrom) / PP_DEFENCE.wideOver, 0, 1)
  const c = w * clamp((PP_DEFENCE.corner - bo) / 3, 0, 1)
  const at = ([x, out]: Spot): Vec2 => ({ x, y: dir * (Math.max(out, 1.5) - COURT.halfLength) })
  // One spot from its middle, wing and corner versions.
  const pick = (mid: Spot, wing: Spot, corner: Spot): Vec2 => {
    const x = lerp(lerp(mid[0], wing[0], w), corner[0], c)
    const out = lerp(lerp(mid[1], wing[1], w), corner[1], c)
    return at([x, out])
  }
  // Inside a ball on the wing: between it and the middle, a little goal-side (the shot and the ball
  // inside shut), never further out than `top`.
  const inside: Spot = [s * 3.1, clamp(bo - 2, 5, PP_DEFENCE.top - 1.5)]
  const frontOut = clamp(bo - 3, 7, PP_DEFENCE.top)
  const nearPost: Spot = [s * 2.6, 1.8]
  const farPost: Spot = [-s * 1.8, 2.5]
  if (powerPlayZone(state, team) === 'diamond')
    return withBackPost(state, team, s, c, 1, [
      // Top: in front of their base, just off the middle.
      pick([clamp(bx * 0.25, -2, 2), frontOut], [s * 1.6, clamp(bo - 2.5, 7, 9)], [s * 1.2, 6.5]),
      // Last man: in front of goal; the far post with the ball in the corner.
      pick([bx * 0.1, 3.5], [-s * 0.8, 3], farPost),
      // Ball side: beside the middle; inside a wing ball; the near post.
      pick([s * 2.6 + bx * 0.1, 5.5], inside, nearPost),
      // Far side: beside the middle; tucked into the middle with the ball wide.
      pick([-s * 2.6 + bx * 0.1, 5.5], [-s * 1.5, 5], [-s * 1.2, 4.5]),
    ])
  const front = clamp(bo - 3, 7, PP_DEFENCE.top - 0.5)
  return withBackPost(state, team, s, c, 3, [
    // Front pair: the ball-side man inside a wing ball, the other into the middle.
    pick([s * 2.1 + 0.15 * bx, front], inside, [s * 2, 6]),
    pick([-s * 2.1 + 0.15 * bx, front], [-s * 0.5, 7.5], [-s * 0.5, 6.5]),
    // Back pair: either side of goal; near post and far post with the ball in the corner.
    pick([s * 2 + 0.1 * bx, 3.6], [s * 2.6, 3.2], nearPost),
    pick([-s * 2 + 0.1 * bx, 3.6], [-s * 2, 3.2], farPost),
  ])
}

function withBackPost(
  state: MatchState,
  team: TeamId,
  s: number,
  c: number,
  farIdx: number,
  spots: Vec2[],
): Vec2[] {
  const dir = state.teams[team].attackDir
  const w = c > 0 ? 1 : 0
  // The man of theirs nearest our goal on the far side, close in (the back-post man): the far-post
  // spot moves half-way to goal-side of him, so the ball across to the far post is not a tap-in.
  const ownGoal = { x: 0, y: -dir * COURT.halfLength }
  let far: PlayerState | null = null
  for (const q of state.players) {
    if (q.team === team || q.offCourt || q.role === 'GK' || q.id === state.ball.ownerId) continue
    if (Math.sign(q.pos.x) === s && w > 0) continue
    const d = dist(q.pos, ownGoal)
    if (d < PP_DEFENCE.backPost && (!far || d < dist(far.pos, ownGoal))) far = q
  }
  if (far && w > 0) {
    const g = addScaled(far.pos, normalize(sub(ownGoal, far.pos)), 1)
    const f = spots[farIdx]!
    spots[farIdx] = { x: (f.x + g.x) / 2, y: (f.y + g.y) / 2 }
  }
  return spots
}

/**
 * This defender's spot in the zone, or null when the team is not defending a 4 v 5 (or `p` is the
 * keeper). The men on the court each take a spot with the least walking between them; the human's own
 * man is given the spot nearest him first (the AI never moves him; his teammates fill round him).
 */
export function powerPlaySpot(state: MatchState, p: PlayerState): Vec2 | null {
  if (p.role === 'GK' || p.offCourt || !defendingPowerPlay(state, p.team)) return null
  const all = powerPlaySpots(state, p.team)
  const men = state.players.filter((q) => q.team === p.team && q.role !== 'GK' && !q.offCourt)
  // (A man short: the first spots, the top and the last man, are kept.)
  const spots = all.slice(0, Math.min(all.length, men.length))
  const open = spots.map((_, i) => i)
  const human =
    state.humanTeam === p.team && !state.drill ? men.find((q) => q.id === state.controlledId) : undefined
  if (human) {
    let k = open[0]!
    for (const i of open) if (dist(spots[i]!, human.pos) < dist(spots[k]!, human.pos)) k = i
    if (human.id === p.id) return spots[k]!
    open.splice(open.indexOf(k), 1)
  }
  const others = men.filter((q) => q.id !== human?.id)
  let best: number[] = []
  let bestCost = Infinity
  const rec = (i: number, used: number[], cost: number) => {
    if (cost >= bestCost) return
    if (i === others.length) {
      bestCost = cost
      best = [...used]
      return
    }
    for (const k of open) {
      if (used.includes(k)) continue
      used.push(k)
      rec(i + 1, used, cost + dist(others[i]!.pos, spots[k]!))
      used.pop()
    }
  }
  rec(0, [], 0)
  const k = best[others.findIndex((q) => q.id === p.id)]
  return k !== undefined ? spots[k]! : null
}

/**
 * The carrier is pressed (the normal press): close in anywhere; and (not `closeOnly`: a pass to him is
 * gone for) inside the central channel near our goal. A carrier driving into the channel is closed by
 * the block (closeTheDrive), not by a man leaving it. Round the outside (their V, the corners, the
 * keeper) the zone holds.
 */
export function powerPlayPress(
  state: MatchState,
  team: TeamId,
  owner: PlayerState,
  closeOnly = false,
): boolean {
  const dir = state.teams[team].attackDir
  const d = dist(owner.pos, { x: 0, y: -dir * COURT.halfLength })
  if (d < PP_DEFENCE.close) return true
  return !closeOnly && Math.abs(owner.pos.x) < PP_DEFENCE.channel && d < PP_DEFENCE.press
}
