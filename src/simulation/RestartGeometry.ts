import type { Vec2 } from '../core/math/vec2'
import type { MatchState, RestartInfo, TeamId } from './MatchState'
import { COURT, PENALTY_KICK, POST_X } from './SimulationConfig'

/**
 * Where a player within `radius` of a restart spot goes to keep his distance: straight away from the
 * ball to `radius` - unless that would take him over a touchline (or, with `goalLines`, a goal line),
 * when it is the nearest point at that distance that is on the court.
 */
export function restartRingSpot(target: Vec2, spot: Vec2, radius: number, goalLines: boolean): Vec2 {
  const margin = 0.3
  const dx = target.x - spot.x
  const dy = target.y - spot.y
  const d = Math.hypot(dx, dy)
  const base = d > 1e-3 ? Math.atan2(dy, dx) : Math.atan2(0, -Math.sign(spot.x) || 1)
  const at = (a: number) => ({ x: spot.x + Math.cos(a) * radius, y: spot.y + Math.sin(a) * radius })
  const p = d >= radius ? target : at(base)
  const bx = COURT.halfWidth - margin
  const by = goalLines ? COURT.halfLength - margin : Infinity
  if (Math.abs(p.x) <= bx && Math.abs(p.y) <= by) return p
  for (let i = 1; i <= 36; i++) {
    // Fan out from the straight-away direction, alternately either side, 10 degrees a step.
    const q = at(base + (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 18)
    if (Math.abs(q.x) <= bx && Math.abs(q.y) <= by) return q
  }
  return { x: Math.max(-bx, Math.min(bx, p.x)), y: Math.max(-by, Math.min(by, p.y)) }
}

/** How far behind the ball the taker of a kick-in or corner stands (metres). */
export const TAKER_BEHIND = 0.5
/** Kick-off: the taker stands this far behind the ball. */
export const KICKOFF_BEHIND = 0.35
/** Kick-ins must be played into the court: minimum component of the aim across the touch line. */
const KICK_IN_MIN_INWARD = 0.15
/** Penalties and DFKSAFs are kicked forward: minimum component of the aim towards the goal. */
const PENALTY_MIN_FORWARD = 0.3

/**
 * Direction pointing into the court from a restart spot: kick-ins face across the court, corners
 * diagonally into the court, the kick-off towards the opponent half.
 */
export function restartInward(state: MatchState, r: Pick<RestartInfo, 'type' | 'spot' | 'team'>): Vec2 {
  if (r.type === 'kickIn') return { x: -Math.sign(r.spot.x) || 1, y: 0 }
  if (r.type === 'corner') {
    const k = Math.SQRT1_2
    return { x: -Math.sign(r.spot.x) * k, y: -Math.sign(r.spot.y) * k }
  }
  return { x: 0, y: state.teams[r.team].attackDir }
}

/**
 * Keep an aim direction legal for the restart: kick-ins and corners must be played into the court
 * (a corner may go anywhere into the court quarter, a kick-in anywhere except back over the line);
 * the kick-off can go in any direction.
 */
export function clampRestartAim(
  state: MatchState,
  r: Pick<RestartInfo, 'type' | 'spot' | 'team' | 'kick'>,
  dir: Vec2,
): Vec2 {
  const l = Math.hypot(dir.x, dir.y)
  if (l < 1e-6) return restartInward(state, r)
  let x = dir.x / l
  let y = dir.y / l
  if (r.type === 'kickIn') {
    const inX = -Math.sign(r.spot.x) || 1
    if (x * inX < KICK_IN_MIN_INWARD) {
      x = inX * KICK_IN_MIN_INWARD
      y = Math.sign(y || 1) * Math.sqrt(1 - KICK_IN_MIN_INWARD * KICK_IN_MIN_INWARD)
    }
  } else if (r.type === 'corner') {
    const inX = -Math.sign(r.spot.x)
    const inY = -Math.sign(r.spot.y)
    if (x * inX < 0.05) x = inX * 0.05
    if (y * inY < 0.05) y = inY * 0.05
    const n = Math.hypot(x, y)
    x /= n
    y /= n
  } else if (r.kick) {
    // Penalty and DFKSAF: kicked forward, towards the goal.
    const fwd = state.teams[r.team].attackDir
    if (y * fwd < PENALTY_MIN_FORWARD) {
      y = fwd * PENALTY_MIN_FORWARD
      x = Math.sign(x || 1) * Math.sqrt(1 - PENALTY_MIN_FORWARD * PENALTY_MIN_FORWARD)
    }
  }
  return { x, y }
}

/**
 * Where the taker stands: behind the ball along the aim direction, so the ball is always in front of
 * him on the line (or on the centre spot). At a goal clearance the keeper gathers the ball itself.
 */
export function restartTakerSpot(state: MatchState, r: RestartInfo): Vec2 {
  if (r.type === 'goalClearance') return { ...r.spot }
  const aim = r.aimDir ?? restartInward(state, r)
  const back = r.type === 'kickoff' ? KICKOFF_BEHIND : TAKER_BEHIND
  const p = { x: r.spot.x - aim.x * back, y: r.spot.y - aim.y * back }
  // Stay within the run-off area.
  const bx = COURT.halfWidth + COURT.runOff - 0.05
  const by = COURT.halfLength + COURT.runOff - 0.05
  return { x: Math.max(-bx, Math.min(bx, p.x)), y: Math.max(-by, Math.min(by, p.y)) }
}

/** The mark `mark` metres in front of the goal `defending` defends (penalty mark 6, 10 m mark 10). */
export function markSpot(state: MatchState, defending: TeamId, mark: number): Vec2 {
  return { x: 0, y: -state.teams[defending].attackDir * (COURT.halfLength - mark) }
}

/** The angle (radians) the goal mouth `defending` defends subtends from `pos`. */
export function goalMouthAngle(state: MatchState, defending: TeamId, pos: Vec2): number {
  const gy = -state.teams[defending].attackDir * COURT.halfLength
  const a1 = Math.atan2(gy - pos.y, COURT.goalHalfWidth - pos.x)
  const a2 = Math.atan2(gy - pos.y, -COURT.goalHalfWidth - pos.x)
  const d = Math.abs(a1 - a2)
  return d > Math.PI ? 2 * Math.PI - d : d
}

/**
 * Where a DFKSAF against `offenders` is taken for a foul at `foulPos`: the 10 m mark; for a foul
 * within 10 m of the end line the fouled team may take it where it happened instead, and does when
 * the goal mouth looks wider from there than from the mark (the same choice for both teams).
 */
export function dfksafSpot(state: MatchState, offenders: TeamId, foulPos: Vec2): Vec2 {
  const mark = markSpot(state, offenders, COURT.secondPenaltyMark)
  const depth = COURT.halfLength + state.teams[offenders].attackDir * foulPos.y
  if (depth >= PENALTY_KICK.dfksafChoiceDepth) return mark
  return goalMouthAngle(state, offenders, foulPos) > goalMouthAngle(state, offenders, mark)
    ? { ...foulPos }
    : mark
}

/** Inside the penalty area of the goal `defending` defends (with a margin outside the line). */
function inPenaltyArea(state: MatchState, defending: TeamId, pos: Vec2, margin: number): boolean {
  const depth = COURT.halfLength + state.teams[defending].attackDir * pos.y
  const ax = Math.abs(pos.x)
  const r = COURT.penaltyAreaRadius + margin
  return ax <= POST_X ? depth <= r : Math.hypot(ax - POST_X, Math.max(0, depth)) <= r
}

/**
 * Penalty or DFKSAF: whether a player other than the taker and the defending keeper stands legally:
 * on the court, behind the ball (no nearer the goal line than the ball), outside the penalty area
 * and at least `PENALTY_KICK.distance` from the ball.
 */
export function kickPositionLegal(state: MatchState, r: RestartInfo, pos: Vec2, slack = 0): boolean {
  const dir = state.teams[r.team].attackDir
  const defending: TeamId = r.team === 0 ? 1 : 0
  return (
    (pos.y - r.spot.y) * dir <= slack &&
    Math.abs(pos.x) <= COURT.halfWidth + slack &&
    Math.abs(pos.y) <= COURT.halfLength + slack &&
    !inPenaltyArea(state, defending, pos, -slack) &&
    Math.hypot(pos.x - r.spot.x, pos.y - r.spot.y) >= PENALTY_KICK.distance - slack
  )
}

/** The legal spot (see `kickPositionLegal`) nearest `pos` for a penalty or DFKSAF. */
export function kickLegalSpot(state: MatchState, r: RestartInfo, pos: Vec2): Vec2 {
  if (kickPositionLegal(state, r, pos)) return pos
  const margin = 0.3
  const dir = state.teams[r.team].attackDir
  const bx = COURT.halfWidth - margin
  const by = COURT.halfLength - margin
  const behindY = (pos.y - r.spot.y) * dir > -0.2 ? r.spot.y - dir * 0.2 : pos.y
  const q = { x: Math.max(-bx, Math.min(bx, pos.x)), y: Math.max(-by, Math.min(by, behindY)) }
  if (kickPositionLegal(state, r, q)) return q
  // Search rings round the ball for the legal point nearest him.
  let best: Vec2 | null = null
  let bestD = Infinity
  for (const rad of [0.2, 1.2, 2.6, 4.5]) {
    for (let k = 0; k < 72; k++) {
      const a = (k * Math.PI) / 36
      const c = {
        x: r.spot.x + Math.cos(a) * (PENALTY_KICK.distance + rad),
        y: r.spot.y + Math.sin(a) * (PENALTY_KICK.distance + rad),
      }
      if (Math.abs(c.x) > bx || Math.abs(c.y) > by || !kickPositionLegal(state, r, c)) continue
      const d = Math.hypot(c.x - pos.x, c.y - pos.y)
      if (d < bestD) {
        bestD = d
        best = c
      }
    }
    if (best) return best
  }
  return q
}

/** The defending keeper at a penalty: on his goal line between the posts. */
export function penaltyKeeperSpot(state: MatchState, r: RestartInfo, pos: Vec2): Vec2 {
  const dir = state.teams[r.team].attackDir
  return { x: Math.max(-1, Math.min(1, pos.x)), y: dir * (COURT.halfLength - 0.3) }
}
