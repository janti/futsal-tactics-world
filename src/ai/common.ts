/** Shared AI helpers and constants (difficulty, team geometry queries, shooting lanes). */
import { clamp } from '../core/math/scalar'
import { closestOnSegment, dist, len, sub, type Vec2 } from '../core/math/vec2'
import type { MatchEvent } from '../simulation/Events'
import type { MatchState, PlayerState, TeamId } from '../simulation/MatchState'
import { COURT, POST_X } from '../simulation/SimulationConfig'
import { baseAnchor } from './positioning/Formation'
import { PRESSING } from '../simulation/Tactics'
import { pressTriggerActive } from './team/pressing'
import { DIFFICULTY, type DifficultyParams } from '../simulation/Difficulty'

export interface AIActions {
  /** `arrival`: wanted ball speed at the receiver (default: a normal pass). */
  pass(
    p: PlayerState,
    dir: Vec2,
    through: boolean,
    receiver: PlayerState | null,
    power?: number,
    arrival?: number,
  ): void
  shoot(p: PlayerState, dir: Vec2, power: number): void
  /** Goalkeeper throw from the hands (same throw a human keeper makes). */
  throwBall(p: PlayerState, dir: Vec2, power: number): void
  /** A chip (dink) from the feet: `power` 0..1 sets height and length (the human's chip key). */
  chip(p: PlayerState, dir: Vec2, power: number): void
  /** A ball lifted over the defence to come down at `target` for `receiver` running there. */
  loft(p: PlayerState, receiver: PlayerState, target: Vec2, apex: number): void
  /** A lobbed shot (dink) over a keeper who has come out, coming down in the goal at `target`. */
  lobShot(p: PlayerState, target: Vec2, apex: number): void
  /** Goalkeeper throw in an arc from the hands to a teammate (over the opponents). */
  lobThrow(p: PlayerState, receiver: PlayerState, apex: number): void
  /** Stab the ball away from the carrier when at it (`POKE`); optional for test doubles. */
  poke?(p: PlayerState): void
  /** AI-layer events (rotations) into the match event stream; optional for test doubles. */
  emitEvent?(e: MatchEvent): void
}

/** Goal clearance: the alas start this much deeper (metres) so the keeper has an easier angle out to the wing. */
export const GOAL_CLEARANCE_ALA_DROP = 2.5
/**
 * Goal clearance: the whole team's starting shape (pohjakasi, 4-0, ...) stands this much higher
 * (metres) than the formation anchors put it: they started the movement a little too deep (user, 2026-12).
 */
export const GOAL_CLEARANCE_LIFT = 0.75
/** Our keeper has the ball in open play: the alas drop this much (metres) to offer an easy ball. */
export const KEEPER_BALL_ALA_DROP = 2

/** Seconds of immediate sprinting back into shape after losing the ball. */
export const RECOVER_TIME = 1.6

/** Distance from our goal within which the carrier is pressed tightly (from the team's pressing height). */
export function pressEngageDistance(state: MatchState, team: TeamId): number {
  // A pressing trigger: go in tight wherever the ball is.
  if (pressTriggerActive(state, team)) return 60
  const h = state.teams[team].tactics.pressing
  // (The Lab drill's passive defence keeps the earlier, looser press: it only shows the shape.)
  if (state.drill) return { low: 15, mid: 22, high: 40 }[h]
  return PRESSING.engageDistance[h] + (state.teams[team].tactics.pressTuning?.engage ?? 0)
}

/**
 * Goal clearance: players not under human control keep out of the clearing team's penalty area.
 * Returns `pos`, or the nearest point just outside the area.
 */
export function outsideClearanceArea(state: MatchState, pos: Vec2, team?: TeamId): Vec2 {
  const clTeam = team ?? state.clearance?.team
  if (clTeam === undefined) return pos
  const dir = state.teams[clTeam].attackDir
  const goalY = -dir * COURT.halfLength
  const r = COURT.penaltyAreaRadius + 0.7
  const depth = (pos.y - goalY) * dir
  const ax = Math.abs(pos.x)
  const inside = ax <= POST_X ? depth <= r : Math.hypot(ax - POST_X, Math.max(0, depth)) <= r
  if (!inside) return pos
  if (ax <= POST_X) return { x: pos.x, y: goalY + dir * r }
  const c = { x: Math.sign(pos.x) * POST_X, y: goalY }
  const off = { x: pos.x - c.x, y: Math.max(0.1, depth) * dir }
  const l = Math.hypot(off.x, off.y)
  return { x: c.x + (off.x / l) * r, y: c.y + (off.y / l) * r }
}

export function difficultyFor(state: MatchState, team: TeamId): DifficultyParams {
  return state.humanTeam !== null && team !== state.humanTeam
    ? DIFFICULTY[state.difficulty]
    : DIFFICULTY.normal
}

export function kickoffAnchor(state: MatchState, p: PlayerState): Vec2 {
  const own = state.restart?.type === 'kickoff' ? state.restart.team === p.team : false
  return baseAnchor(kickoffRole(state, p), own ? 'kickoffOwn' : 'kickoffOpp', state.teams[p.team].attackDir)
}

/**
 * The way to the kick-off spot for the team not taking it (the user's video, 2026-12-21: a man coming
 * back from the celebration went all round the centre circle through the other half while everybody
 * waited): over the halfway line on the side he is on, then along the circle in his own half.
 */
export function kickoffWay(state: MatchState, p: PlayerState, target: Vec2): Vec2 {
  const r = state.restart
  if (r?.type !== 'kickoff' || r.team === p.team || p.role === 'GK') return target
  const dir = state.teams[p.team].attackDir
  const clear = COURT.centerCircleRadius + 0.7
  if (dir * p.pos.y > -0.3)
    return { x: (Math.sign(p.pos.x) || 1) * Math.max(clear, Math.abs(p.pos.x)), y: -dir }
  const c = { x: 0, y: 0 }
  if (dist(closestOnSegment(p.pos, target, c).point, c) >= clear - 0.2) return target
  const at = Math.atan2(p.pos.y, p.pos.x)
  const turn = Math.atan2(target.y, target.x) - at
  const short = Math.atan2(Math.sin(turn), Math.cos(turn))
  const next = at + Math.sign(short) * Math.min(Math.abs(short), 0.5)
  return { x: Math.cos(next) * clear, y: Math.sin(next) * clear }
}

/**
 * Whose kick-off spot a player takes: his own, but a pivot who is not taking the kick-off (another man
 * took it while he was being substituted) stands in the taker's spot, so that two men do not stand
 * side by side at the ball with a gap in the shape (the user, 2026-12-09).
 */
export function kickoffRole(state: MatchState, p: PlayerState): PlayerState['role'] {
  const r = state.restart
  if (r?.type !== 'kickoff' || r.team !== p.team || p.role !== 'PIVOT' || p.id === r.takerId) return p.role
  const taker = state.players[r.takerId]
  return taker && taker.role !== 'PIVOT' && taker.role !== 'GK' ? taker.role : p.role
}

/** The deepest outfield player of a team (stays as cover; makes no forward runs). */
export function deepestOutfield(state: MatchState, team: TeamId): number | null {
  const dir = state.teams[team].attackDir
  let best: PlayerState | null = null
  for (const t of state.players)
    if (t.team === team && t.role !== 'GK' && (!best || t.pos.y * dir < best.pos.y * dir)) best = t
  return best ? best.id : null
}

/** The deepest outfield player of his team (the last man): he does not take players on. */
export function isLastMan(state: MatchState, p: PlayerState): boolean {
  const dir = state.teams[p.team].attackDir
  for (const t of state.players)
    if (t.team === p.team && t.role !== 'GK' && t.id !== p.id && t.pos.y * dir < p.pos.y * dir) return false
  return true
}

/** No opponent within `range` metres in a 60-degree cone ahead of the player. */
export function spaceAhead(state: MatchState, p: PlayerState, heading: Vec2, range: number): boolean {
  for (const o of state.players) {
    if (o.team === p.team) continue
    const to = sub(o.pos, p.pos)
    const d = len(to)
    if (d > range) continue
    if (to.x * heading.x + to.y * heading.y > d * 0.5) return false
  }
  return true
}

/** How dangerous a position is for scoring: close to goal with a shooting angle (0..1). */
export function scoringValue(state: MatchState, team: number, pos: Vec2): number {
  const dir = state.teams[team as 0 | 1].attackDir
  const goal = { x: 0, y: dir * COURT.halfLength }
  const d = dist(pos, goal)
  const depthToLine = Math.abs(goal.y - pos.y)
  const angle = Math.abs(pos.x) < depthToLine * 1.6 + 1 ? 1 : 0.3
  return clamp((16 - d) / 10, 0, 1) * angle
}

/**
 * Openness of the best shooting lane: towards either corner of the goal, ignoring the goalkeeper
 * (who always stands on the line; beating him is the shot's job). Outfield blockers count.
 */
export function shootingLane(state: MatchState, p: PlayerState, goalY: number): number {
  let best = -Infinity
  for (const cx of [-1.15, 1.15]) {
    const target = { x: cx, y: goalY }
    let open = Infinity
    for (const o of state.players) {
      if (o.team === p.team || o.role === 'GK') continue
      const { point, t } = closestOnSegment(p.pos, target, o.pos)
      open = Math.min(open, dist(point, o.pos) - t * 0.3)
    }
    best = Math.max(best, open)
  }
  return best
}
