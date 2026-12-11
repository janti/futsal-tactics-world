/** Team attacking movement: support positions, runs in behind, back post, set-piece routine. */
import { clamp } from '../../core/math/scalar'
import { moveStarted, rotationMove } from './rotations'
import { shotValueAt } from './rotationValue'
import { coveredBaseRunner } from './rotationSupport'
import { addScaled, closestOnSegment, dist, len, normalize, sub, type Vec2 } from '../../core/math/vec2'
import { laneOpenness, predictPassTarget, pressureOn } from '../../physics/PassingPhysics'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import { COURT } from '../../simulation/SimulationConfig'
import {
  routinesFor,
  ROUTINE_MOVE_SPEED,
  type CustomRoutine,
  type RoutineRole,
  type SetPieceKind,
  type SetPieceRoutineId,
} from '../../simulation/Tactics'
import { deepestOutfield } from '../common'
import { passInterceptable } from '../passing'
import { controlAt } from '../spatial/PitchControl'

export type { RoutineRole } from '../../simulation/Tactics'

/** Set-piece routines are played from free kicks this close to goal (m) and not shot directly. */
export const FREE_KICK_ROUTINE_RANGE = 16

interface RoutineSlot {
  role: RoutineRole
  start: Vec2
  /** Where he goes once the taker has been at the ball this long (s). */
  at: number
  to: Vec2
}

/** Which set piece a restart is for its team (null: no routine: own half, a penalty, a direct shot...). */
export function setPieceKind(state: MatchState, team: TeamId): SetPieceKind | null {
  const r = state.restart
  if (!r || r.team !== team || r.kick) return null
  const dir = state.teams[team].attackDir
  if (r.type === 'corner') return 'corner'
  if (r.type === 'kickIn') return r.spot.y * dir >= 2 ? 'kickIn' : null
  if (r.type !== 'freeKick') return null
  const goalY = dir * COURT.halfLength
  if (Math.hypot(r.spot.x, goalY - r.spot.y) > FREE_KICK_ROUTINE_RANGE) return null
  return 'freeKick'
}

/**
 * Attacking corner, kick-in (in the attacking half) or free kick near goal: the routine chosen in the
 * team's tactics (`setPieces`: the picked ones, varied; none picked: all) with movement so the taker has options. Roles are fixed
 * once per restart; spots move with the time since the taker got ready. See `SetPieceChoice`.
 */
export function setPieceRoutine(
  state: MatchState,
  team: TeamId,
): { id: number; spot: Vec2; role: RoutineRole }[] | null {
  const kind = setPieceKind(state, team)
  if (!kind) return null
  const r = state.restart!
  const dir = state.teams[team].attackDir
  const goalY = dir * COURT.halfLength
  const side = Math.sign(r.spot.x) || 1
  const inCourt = (v: Vec2) => ({ x: clamp(v.x, -9.2, 9.2), y: clamp(v.y, -18.8, 18.8) })
  // `at`: from the ball, inward (towards the middle) and back (away from the goal); `g`: from the goal,
  // across (+: the ball's side) and out.
  const at = (a: number, b: number) => inCourt({ x: r.spot.x - side * a, y: r.spot.y - dir * b })
  const g = (x: number, d: number) => inCourt({ x: side * x, y: goalY - dir * d })
  if (!r.routine) {
    const tt = state.teams[team].tactics
    const list = routinesFor(tt.setPieces, kind, tt.customRoutines)
    r.routine = list[(state.tick + Math.round(Math.abs(r.spot.x) * 7)) % list.length]!
  }
  // (At a kick-in the deep man stays behind the ball, by halfway.)
  const own = customRoutineOf(state, team, kind, r.routine)
  const slots = own
    ? own.slots.map((s) => ({
        role: s.role,
        start: at(s.start.a, s.start.b),
        at: s.at,
        path: s.path.map((m) => at(m.a, m.b)),
      }))
    : routineSlots(r.routine, kind, at, g, { x: -side * 1.5, y: -dir * 1 })
  if (!r.routineIds) {
    const free = state.players.filter(
      (p) => p.team === team && p.role !== 'GK' && p.id !== r.takerId && !p.offCourt,
    )
    const ids: number[] = []
    for (const sl of slots) {
      if (!free.length) break
      let bi = 0
      for (let k = 1; k < free.length; k++)
        if (dist(free[k]!.pos, sl.start) < dist(free[bi]!.pos, sl.start)) bi = k
      ids.push(free[bi]!.id)
      free.splice(bi, 1)
    }
    r.routineIds = ids
  }
  const t = r.ready ? r.readyTimer : 0
  return r.routineIds.map((id, k) => {
    const sl = slots[k]!
    return { id, spot: routineSpotAtTime(sl, t), role: sl.role }
  })
}

/**
 * Where a routine man heads `t` seconds after the taker got ready: his start spot until `at`, then
 * each of his moves in turn, the next once this one could be run (`ROUTINE_MOVE_SPEED`).
 */
function routineSpotAtTime(sl: { start: Vec2; at: number; to?: Vec2; path?: Vec2[] }, t: number): Vec2 {
  if (t <= sl.at) return sl.start
  const path = sl.path ?? [sl.to!]
  let left = t - sl.at
  let from = sl.start
  for (const m of path) {
    const leg = dist(from, m) / ROUTINE_MOVE_SPEED
    if (left < leg) return m
    left -= leg
    from = m
  }
  return path[path.length - 1]!
}

/** When the last man of an own routine has run his last move (s after the taker got ready). */
export function routineDoneAt(own: CustomRoutine): number {
  let done = 0
  for (const s of own.slots) {
    let t = s.at
    let from = s.start
    for (const m of s.path) {
      t += Math.hypot(m.a - from.a, m.b - from.b) / ROUTINE_MOVE_SPEED
      from = m
    }
    done = Math.max(done, t)
  }
  return done
}

/** The team's own routine of this id for the set piece (null: a library routine, or not defined). */
export function customRoutineOf(
  state: MatchState,
  team: TeamId,
  kind: SetPieceKind,
  id: SetPieceRoutineId | undefined,
): CustomRoutine | null {
  if (!id || !id.startsWith('own')) return null
  return state.teams[team].tactics.customRoutines?.[kind]?.[id as 'own1'] ?? null
}

/** A routine spot (from the ball) on the court for this restart. */
export function routineSpotAt(state: MatchState, team: TeamId, s: { a: number; b: number }): Vec2 {
  const r = state.restart!
  const dir = state.teams[team].attackDir
  const side = Math.sign(r.spot.x) || 1
  return { x: clamp(r.spot.x - side * s.a, -9.2, 9.2), y: clamp(r.spot.y - dir * s.b, -18.8, 18.8) }
}

function routineSlots(
  routine: SetPieceRoutineId,
  kind: SetPieceKind,
  at: (a: number, b: number) => Vec2,
  g: (x: number, d: number) => Vec2,
  halfway: Vec2,
): RoutineSlot[] {
  switch (routine) {
    case 'mask':
      // Corner: a screen in front of the keeper (the mask), the short man coming to the ball as a
      // decoy, the shooter from deep to the edge of the area, outside the gate, for a firm ball along
      // the floor struck first time.
      return [
        { role: 'runner', start: g(-1.0, 12.5), at: 0.9, to: g(3.5, 10.5) },
        { role: 'screen', start: g(-1.5, 2.0), at: 0.6, to: g(0.4, 2.0) },
        { role: 'short', start: at(5.5, 4.5), at: 0.5, to: at(2.6, 1.8) },
      ]
    case 'backPost':
      return [
        // Free kick: the runner starts beside the ball and goes behind the defenders to the back post.
        { role: 'runner', start: at(3.5, 1.0), at: 0.7, to: g(-1.3, 1.8) },
        { role: 'screen', start: g(1.0, 5.0), at: 0.4, to: g(0.3, 4.0) },
        { role: 'deep', start: at(1.5, 6), at: 99, to: at(1.5, 6) },
      ]
    case 'screen':
      // Kick-in: the runner starts deep and goes round a screen into the space inside, ahead of the ball.
      return [
        { role: 'runner', start: at(6, 5), at: 0.7, to: at(3.2, -2.5) },
        { role: 'screen', start: at(3.5, 1.5), at: 0.3, to: at(4.4, 1.0) },
        { role: 'deep', start: halfway, at: 1.3, to: at(3.5, 7) },
      ]
    case 'square':
      // Free kick: the square ball beside the ball, struck first time; the pivot at the back post.
      return [
        { role: 'short', start: at(3.2, 0.6), at: 0.6, to: at(2.6, -0.2) },
        { role: 'pivot', start: g(-1.2, 2.0), at: 99, to: g(-1.2, 2.0) },
        { role: 'deep', start: at(1.5, 6), at: 99, to: at(1.5, 6) },
      ]
    default: {
      // Corner triangle / kick-in short: the short man comes towards the ball (behind it, to shoot first
      // time), the pivot from the back post out to the front of the area, the deep man shows for the
      // ball back (at a corner about 11 m out, near the shooting zone; at a kick-in behind the ball).
      const deep = kind === 'corner' ? g(-1.5, 11) : halfway
      return [
        { role: 'short', start: at(5.5, 4.5), at: 0.5, to: at(2.6, 1.8) },
        { role: 'pivot', start: g(-1.6, 1.3), at: 0.9, to: g(1.0, 5.5) },
        { role: 'deep', start: deep, at: 1.3, to: at(3.5, 7) },
      ]
    }
  }
}

/**
 * Run in behind ("nousee pystyyn"): a teammate has the ball (typically the pivot holding it up) and
 * the wing ahead of this player is empty, so he sprints forward down that wing into the space behind
 * the defence, offering a through ball. Never the carrier, the keeper or the deepest player (cover).
 */
/** Runs in behind off the human's carrier: this far from goal at most (m), up to this long (m), timers (s). */
export const HUMAN_RUN = { depth: 3.5, length: 17, timer: 3.2 } as const

/** `eager` (a `getForward` duty): one man behind the ball is cover enough (else two). */
export function runInBehind(state: MatchState, p: PlayerState, eager = false): Vec2 | null {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team !== p.team || owner.id === p.id || owner.role === 'GK' || state.ball.inHands)
    return null
  if (p.role === 'GK' || p.aiRunCooldown > 0 || deepestOutfield(state, p.team) === p.id) return null
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  const toGoal = (goalY - p.pos.y) * dir
  if (toGoal < 9 || toGoal > 30) return null
  // The carrier must be holding the ball up with time to play it (not under heavy pressure), and only
  // one player of the team runs at a time.
  // Counter-attack window (just won the ball): go at once, with less cover behind the ball.
  const counter = state.teamPhase[p.team] === 'transitionAttack'
  if (pressureOn(state, owner) > 0.75 || (!counter && owner.aiHoldTimer < 0.25)) return null
  if (state.players.some((t) => t.team === p.team && t.id !== p.id && t.aiRunTimer > 0)) return null
  // Balance: two teammates must stay behind the ball (cover against the counter-attack).
  const dirB = state.teams[p.team].attackDir
  const behindBall = state.players.filter(
    (t) =>
      t.team === p.team &&
      t.role !== 'GK' &&
      t.id !== p.id &&
      t.id !== owner.id &&
      (t.pos.y - owner.pos.y) * dirB < 0,
  ).length
  if (behindBall < (counter || eager ? 1 : 2)) return null
  const side = Math.abs(p.pos.x) > 1 ? Math.sign(p.pos.x) : Math.sign(p.pos.x - owner.pos.x) || 1
  // Off the human's carrier the run goes all the way (the user, 2026-12-08: the runs stopped short).
  const human = owner.id === state.controlledId
  const target = {
    x: side * clamp(Math.abs(p.pos.x) + 1, 5.5, 8),
    y: goalY - dir * Math.max(human ? HUMAN_RUN.depth : 4.5, toGoal - (human ? HUMAN_RUN.length : 13)),
  }
  // The lane must be empty: no outfield defender within 2.5 m of the run (ahead of him).
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK') continue
    if ((o.pos.y - p.pos.y) * dir < -0.5) continue
    const { point } = closestOnSegment(p.pos, target, o.pos)
    if (dist(point, o.pos) < 2.5) return null
  }
  // Only when it actually goes forward from where the ball is (a run beyond the carrier's line).
  if ((target.y - owner.pos.y) * dir < 2) return null
  return target
}

/** Read delay assumed for the opponents when judging a through ball (between a circulation and a forward pass). */
const THROUGH_PASS_READ = 0.2

/** A teammate on a run in behind whose path the carrier can find with a through ball. */
export function runnerOption(state: MatchState, carrier: PlayerState): PlayerState | null {
  const dir = state.teams[carrier.team].attackDir
  let best: PlayerState | null = null
  let bestScore = -Infinity
  for (const t of state.players) {
    if (t.team !== carrier.team || t.id === carrier.id || t.aiState !== 'run' || t.aiRunTimer <= 0) continue
    // A staggered run that has not gone yet is not an option.
    const move = rotationMove(state, t)
    if (move && !moveStarted(state, move)) continue
    if (coveredBaseRunner(state, t)) continue
    if ((t.pos.y - carrier.pos.y) * dir < -1) continue
    if ((t.pos.y - carrier.pos.y) * dir < 2) continue
    const lead = predictPassTarget(carrier, t, true, dir)
    if (laneOpenness(state, carrier.team, carrier.pos, lead) < 1.3) continue
    if (dist(lead, carrier.pos) > 18) continue
    // Real space at the end of the run: no defender within 2.5 m of where the ball is played.
    let space = Infinity
    for (const o of state.players)
      if (o.team !== carrier.team && o.role !== 'GK') space = Math.min(space, dist(o.pos, lead))
    if (space < 3) continue
    if (passInterceptable(state, carrier.team, carrier.pos, lead, THROUGH_PASS_READ)) continue
    // The runner with the best reachable lane and the most room (cross runs: not simply the first).
    const score = Math.min(laneOpenness(state, carrier.team, carrier.pos, lead), 3) + Math.min(space, 6) * 0.3
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

/**
 * The end of a run: where he can be found and score, not behind a defender. Round the run's target, the
 * spot with an open way from the ball and the most room, near the target and (no turning back and
 * forth) near the one he has chosen already.
 */
export function openRunSpot(state: MatchState, p: PlayerState, target: Vec2): Vec2 {
  if (state.drill || dist(p.pos, target) > 9) return target
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  let best = target
  let bestScore = -Infinity
  for (let k = -1; k < 16; k++) {
    const ring = k < 8 ? 1.6 : 3
    const a = (k * Math.PI) / 4 + (k < 8 ? 0 : Math.PI / 8)
    const c = k < 0 ? target : { x: target.x + Math.cos(a) * ring, y: target.y + Math.sin(a) * ring }
    if (Math.abs(c.x) > 8.8 || (goalY - c.y) * dir < 2) continue
    let space = Infinity
    for (const o of state.players)
      if (o.team !== p.team && o.role !== 'GK') space = Math.min(space, dist(o.pos, c))
    const score =
      Math.min(laneOpenness(state, p.team, state.ball.pos, c), 1.6) * 2.2 +
      Math.min(space, 3) * 0.6 +
      shotValueAt(state, p.team, c) * 2 -
      dist(c, target) * 0.3 -
      dist(c, p.pos) * 0.1 +
      (dist(c, p.aiTarget) < 0.8 ? 0.4 : 0)
    if (score > bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}

/** A safe ball to `t` that goes on or to a side (not back). */
function offersProgress(state: MatchState, c: PlayerState, t: PlayerState): boolean {
  const dir = state.teams[c.team].attackDir
  if ((t.pos.y - c.pos.y) * dir < -1.5 || dist(t.pos, c.pos) > 16) return false
  for (const o of state.players)
    if (o.team !== c.team && o.role !== 'GK' && dist(o.pos, t.pos) < 1.5) return false
  return laneOpenness(state, c.team, c.pos, t.pos) >= 0.9 && !passInterceptable(state, c.team, c.pos, t.pos)
}

/**
 * Showing for the ball: the carrier has no safe ball forward or to a side, so the nearest teammates (two
 * at most, never the one who stays behind) go to a free spot beside or ahead of him; otherwise the ball
 * only ever goes back. Null: not him, or not needed.
 */
export function offerSpot(state: MatchState, p: PlayerState): Vec2 | null {
  const c = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!c || c.team !== p.team || c.id === p.id || c.role === 'GK' || state.drill || state.ball.inHands)
    return null
  const dir = state.teams[p.team].attackDir
  // (In the build-up, unpressed, the wide men keep their places beside the ball: see supportPosition.)
  if ((dir * COURT.halfLength - c.pos.y) * dir > 17 && pressureOn(state, c) < 0.45) return null
  const mates = state.players.filter((t) => t.team === p.team && t.role !== 'GK' && t.id !== c.id)
  const last = deepestOutfield(state, p.team)
  const free = mates.filter((t) => t.id !== last && t.id !== state.controlledId && t.aiState !== 'run')
  // The nearest two can show; the further ones keep the depth and the width.
  free.sort((a, b) => dist(a.pos, c.pos) - dist(b.pos, c.pos))
  if (free[0]?.id !== p.id && free[1]?.id !== p.id) return null
  if (mates.some((t) => t.id !== p.id && offersProgress(state, c, t))) return null
  let best: Vec2 | null = null
  let bestScore = -Infinity
  for (let k = 0; k < 14; k++) {
    // From square (a touch behind) round to nearly straight ahead, on either side.
    const a = -0.15 + (k % 7) * 0.22
    const s = k < 7 ? 1 : -1
    for (const r of [4.5, 7]) {
      const at = { x: c.pos.x + s * Math.cos(a) * r, y: c.pos.y + dir * Math.sin(a) * r }
      if (Math.abs(at.x) > 9 || Math.abs(at.y) > 17.5 || dist(at, p.pos) > 7) continue
      let space = Infinity
      for (const o of state.players)
        if (o.team !== p.team && o.role !== 'GK') space = Math.min(space, dist(o.pos, at))
      if (space < 2 || mates.some((t) => t.id !== p.id && dist(t.pos, at) < 2.5)) continue
      if (passInterceptable(state, p.team, c.pos, at)) continue
      const score =
        Math.min(space, 4) * 0.5 +
        Math.min(laneOpenness(state, p.team, c.pos, at), 2) * 0.6 +
        Math.sin(a) * 0.8 -
        dist(at, p.pos) * 0.35 +
        (dist(at, p.aiTarget) < 1 ? 0.5 : 0)
      if (score > bestScore) {
        bestScore = score
        best = at
      }
    }
  }
  return best
}

/**
 * A run up the court is finished: its time ran out on the way, a teammate still has the ball and the
 * runner is up there — he goes on to the end of it instead of stopping (until the run's cooldown ends).
 */
export function runUnfinished(state: MatchState, p: PlayerState): boolean {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (p.aiState !== 'run' || p.aiRunCooldown <= 0 || !owner || owner.team !== p.team || owner.role === 'GK')
    return false
  if (deepestOutfield(state, p.team) === p.id) return false
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  return (
    (goalY - owner.pos.y) * dir < 18 &&
    (goalY - p.aiRunTarget.y) * dir < 12 &&
    (p.aiRunTarget.y - p.pos.y) * dir > -2 &&
    dist(p.pos, p.aiRunTarget) < 9
  )
}

/**
 * Follow-up: when a teammate shoots, the attacker best placed for it (not the shooter, not the
 * deepest player) attacks the back post for a rebound or a tap-in.
 */
export function followUpTarget(state: MatchState, p: PlayerState): Vec2 | null {
  const b = state.ball
  if (!b.isShot || b.mode !== 'free' || b.lastTouchTeam !== p.team || b.lastTouchId === p.id) return null
  if (p.role === 'GK' || deepestOutfield(state, p.team) === p.id) return null
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  if (b.vel.y * dir <= 0) return null
  // Far post relative to the shot's line.
  const crossX = b.pos.x + (b.vel.x * (goalY - b.pos.y)) / (b.vel.y || 1e-6)
  const farSide = crossX >= 0 ? -1 : 1
  const spot = { x: farSide * 1.8, y: goalY - dir * 1.4 }
  // Only the nearest suitable attacker goes (one man on the rebound).
  let best: PlayerState | null = null
  for (const t of state.players) {
    if (
      t.team !== p.team ||
      t.role === 'GK' ||
      t.id === b.lastTouchId ||
      deepestOutfield(state, p.team) === t.id
    )
      continue
    if (!best || dist(t.pos, spot) < dist(best.pos, spot)) best = t
  }
  return best && best.id === p.id && dist(p.pos, spot) < 16 ? spot : null
}

/**
 * Ball on a wing near goal: the attacker best placed (not the carrier, not the deepest) takes the
 * back post, ready for a cross or a shot that comes across goal.
 */
export function backPostSpot(state: MatchState, p: PlayerState): Vec2 | null {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team !== p.team || owner.id === p.id || p.role === 'GK') return null
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  if (Math.abs(owner.pos.x) < 2.5 || (goalY - owner.pos.y) * dir > 15) return null
  // About 1.4 m from the far post (1.9 m across, 1.3 m off the line): open for the ball across (past
  // the keeper) and the tap-in into the empty net.
  const spot = { x: -Math.sign(owner.pos.x) * 1.9, y: goalY - dir * 1.3 }
  let best: PlayerState | null = null
  for (const t of state.players) {
    if (t.team !== p.team || t.role === 'GK' || t.id === owner.id || deepestOutfield(state, p.team) === t.id)
      continue
    if (!best || dist(t.pos, spot) < dist(best.pos, spot)) best = t
  }
  return best && best.id === p.id ? spot : null
}

/**
 * Square option for the deepest player: when our deepest outfield player has the ball in the build-up
 * and turns to one side, the ala on that side drops to his level out wide, offering an easy square
 * pass (not straight away: only once he has turned that way).
 */
export function squareOptionSpot(state: MatchState, p: PlayerState): Vec2 | null {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team !== p.team || owner.id === p.id || owner.role === 'GK' || p.role === 'GK')
    return null
  if (deepestOutfield(state, p.team) !== owner.id || state.ball.inHands) return null
  const dir = state.teams[p.team].attackDir
  // Build-up only: up to a few metres into the opponents' half.
  if (owner.pos.y * dir > 4) return null
  const lateral = Math.cos(owner.facing)
  if (Math.abs(lateral) < 0.3) return null
  const side = Math.sign(lateral)
  const spot = {
    x: side * clamp(Math.abs(owner.pos.x) + 5.5, 5.5, 8.6),
    y: clamp(owner.pos.y + dir * 0.6, -COURT.halfLength + 4, COURT.halfLength - 4),
  }
  if (Math.abs(spot.x - owner.pos.x) < 4) return null
  // The ala on that side: the teammate (not the most advanced one) on that side nearest the spot.
  const dirMost = state.players
    .filter((t) => t.team === p.team && t.role !== 'GK')
    .reduce((a, t) => ((t.pos.y - a.pos.y) * dir > 0 ? t : a))
  let best: PlayerState | null = null
  for (const t of state.players) {
    if (t.team !== p.team || t.role === 'GK' || t.id === owner.id || t.id === dirMost.id) continue
    if (Math.sign(t.pos.x) !== side && Math.abs(t.pos.x) > 1) continue
    if (!best || dist(t.pos, spot) < dist(best.pos, spot)) best = t
  }
  return best && best.id === p.id ? spot : null
}

/**
 * Helping the pivot: when our most advanced player has the ball in the attacking half, the nearest
 * teammate comes to a lay-off spot a few metres behind him on the inside (a first-time shot from
 * there) and the next one attacks the far post. The deepest player stays back.
 */
export function pivotSupportSpot(
  state: MatchState,
  p: PlayerState,
): { spot: Vec2; kind: 'deep' | 'layoff' | 'farPost' } | null {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team !== p.team || owner.id === p.id || owner.role === 'GK' || p.role === 'GK')
    return null
  const dir = state.teams[p.team].attackDir
  if (owner.pos.y * dir < 1) return null
  const deepest = deepestOutfield(state, p.team)
  const mates = state.players.filter((t) => t.team === p.team && t.role !== 'GK' && t.id !== owner.id)
  if (mates.some((t) => (t.pos.y - owner.pos.y) * dir > 0)) return null // he is not the furthest up
  if (p.id === deepest) return null
  const goalY = dir * COURT.halfLength
  const side = Math.sign(owner.pos.x) || 1
  const layoff = {
    x: clamp(owner.pos.x * 0.4 - side * 1.8, -6, 6),
    y: clamp(owner.pos.y - dir * 4, -COURT.halfLength + 3, COURT.halfLength - 3),
  }
  const farPost = { x: -side * 1.8, y: goalY - dir * 2.5 }
  let helpers = mates.filter((t) => t.id !== deepest)
  if (helpers.length === 0) return null
  // Space on a wing in behind: the nearest helper carries his run on deep down that wing (to the
  // edge of the area), where the pivot can play him into a scoring position.
  let deep: { spot: Vec2; runner: PlayerState } | null = null
  for (const s of [side, -side]) {
    const spot = { x: s * 6.2, y: goalY - dir * 4.5 }
    let free = true
    for (const o of state.players)
      if (o.team !== p.team && o.role !== 'GK' && dist(o.pos, spot) < 3) free = false
    if (!free || laneOpenness(state, p.team, owner.pos, spot) < 0.8) continue
    const runner = helpers.reduce((a, t) => (dist(t.pos, spot) < dist(a.pos, spot) ? t : a))
    if (!deep || dist(runner.pos, spot) < dist(deep.runner.pos, deep.spot)) deep = { spot, runner }
  }
  if (deep) {
    if (deep.runner.id === p.id) return { spot: deep.spot, kind: 'deep' }
    helpers = helpers.filter((t) => t.id !== deep!.runner.id)
    if (helpers.length === 0) return null
  }
  const first = helpers.reduce((a, t) => (dist(t.pos, layoff) < dist(a.pos, layoff) ? t : a))
  if (first.id === p.id) return { spot: layoff, kind: 'layoff' }
  const rest = helpers.filter((t) => t.id !== first.id)
  if (rest.length === 0) return null
  const second = rest.reduce((a, t) => (dist(t.pos, farPost) < dist(a.pos, farPost) ? t : a))
  return second.id === p.id ? { spot: farPost, kind: 'farPost' } : null
}

/** The pivot with the ball out on a wing (|x| over `ballWide` m): his middle spot is `middleX` m to its side. */
export const PIVOT_WING = { ballWide: 4.5, middleX: 2.5 } as const

/**
 * The pivot does not stay in the middle: every few seconds he moves between the middle, the ball-side
 * wing and the far post/wing to find space (deterministic rhythm per team and half).
 */
export function pivotAnchor(state: MatchState, p: PlayerState, anchor: Vec2): Vec2 {
  const dir = state.teams[p.team].attackDir
  const phase = Math.floor((state.tick + p.team * 157) / (60 * 4.5)) % 3
  const ballSide = Math.sign(state.ball.pos.x) || 1
  // The ball out on a wing: he shows down that wing (the ball along the line) twice in three, and in
  // between a little to the ball's side of the middle, never on the far side (the user, 2026-12-09: a
  // pivot in the middle drew hard passes across the middle).
  // (Open play only, a team-mate holding it out there: the Lab drills and the set-piece routines, where
  // he strikes the ball first time, have their own spots for him.)
  const holder = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (
    !state.drill &&
    state.phase === 'play' &&
    p.aiSetPieceTimer <= 0 &&
    // (Nor with a spot drawn for him in the Tactical editor: that is where he plays.)
    !state.teams[p.team].tactics.customShape?.spots?.PIVOT &&
    holder?.team === p.team &&
    Math.abs(holder.pos.x) > PIVOT_WING.ballWide
  ) {
    const y = clamp(anchor.y + dir * 1.5, -COURT.halfLength + 3, COURT.halfLength - 3)
    return phase === 0 ? { x: ballSide * PIVOT_WING.middleX, y: anchor.y } : { x: ballSide * 6.2, y }
  }
  if (phase === 0) return anchor
  const x = phase === 1 ? ballSide * 6.2 : -ballSide * 4.5
  // On the wing a little deeper towards the goal line.
  const y = clamp(anchor.y + dir * 1.5, -COURT.halfLength + 3, COURT.halfLength - 3)
  return { x, y }
}

/**
 * Move off the anchor towards a spot with an open passing lane to the ball.
 *
 * Side support in the build-up: a wide player beside the ball (our carrier in the rotation zone) is
 * the easy pass the rotation needs, so he gets free for it — he drops a little (level with the ball or
 * just below it), steps away from his marker and opens the lane, rather than standing high and marked.
 */
export function supportPosition(state: MatchState, p: PlayerState, anchor: Vec2): Vec2 {
  const ballPos = state.ball.pos
  const dir = state.teams[p.team].attackDir
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  const ballDepth = (dir * COURT.halfLength - ballPos.y) * dir
  const side =
    owner !== null &&
    owner.team === p.team &&
    owner.role !== 'GK' &&
    ballDepth > 12 &&
    ballDepth < 36 &&
    Math.max(Math.abs(anchor.x), Math.abs(p.pos.x)) >= 3.5 &&
    Math.abs(anchor.y - ballPos.y) < 9
  let best = anchor
  let bestScore = -Infinity
  // Candidates in rings round the shape position (up to 5 m) and a "show" spot towards the ball.
  const cands: Vec2[] = [anchor]
  for (const r of [1.6, 3.2, 5])
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + (r === 3.2 ? Math.PI / 8 : 0)
      cands.push({ x: anchor.x + Math.cos(a) * r, y: anchor.y + Math.sin(a) * r })
    }
  const toBall = sub(ballPos, p.pos)
  if (len(toBall) > 6) cands.push(addScaled(p.pos, normalize(toBall), Math.min(4, len(toBall) - 5)))
  let marker: PlayerState | null = null
  if (side) {
    // Dropping off: below his spot (and a touch wider), and away from his marker.
    const out = Math.sign(anchor.x || p.pos.x) || 1
    for (const back of [1.5, 3, 4.5])
      for (const wide of [0, 0.8]) cands.push({ x: anchor.x + out * wide, y: anchor.y - dir * back })
    for (const o of state.players)
      if (
        o.team !== p.team &&
        o.role !== 'GK' &&
        dist(o.pos, p.pos) < 4 &&
        (!marker || dist(o.pos, p.pos) < dist(marker.pos, p.pos))
      )
        marker = o
    if (marker) {
      const away = normalize(sub(p.pos, marker.pos))
      cands.push(addScaled(p.pos, away, 2.5))
      cands.push(addScaled(p.pos, normalize({ x: away.x, y: away.y - dir * 0.8 }), 3))
    }
  }
  for (const raw of cands) {
    const c = { x: clamp(raw.x, -9.3, 9.3), y: clamp(raw.y, -18.8, 18.8) }
    const lane = clamp(laneOpenness(state, p.team, ballPos, c), 0, 3)
    const d = dist(c, ballPos)
    // Passing distance: not on top of the carrier, not too far for a ground pass.
    const range = d < 3.5 ? -2 : d > 15 ? -(d - 15) * 0.35 : 0
    // Get free from the marker: distance to the nearest opponent counts.
    let free = Infinity
    for (const o of state.players)
      if (o.team !== p.team && o.role !== 'GK') free = Math.min(free, dist(o.pos, c))
    // Keep spacing from teammates (no two players offering the same option).
    let crowd = 0
    for (const t of state.players)
      if (t.team === p.team && t.id !== p.id && t.id !== state.ball.ownerId && dist(t.pos, c) < 3)
        crowd -= 0.8
    // Slight preference for forward options and for the spot he is already heading to (stability).
    const forward = ((c.y - ballPos.y) * dir) / 20
    const keep = dist(c, p.aiTarget) < 1 ? 0.3 : 0
    // Space our team owns (pitch control): a spot we reach first is a safer option.
    const owned = controlAt(state, p.team, c)
    let score: number
    if (side) {
      // The easy ball to a side: an open lane and a free man count most; level with the ball or a
      // little below it (high up the wing he is marked and the lane goes through his marker).
      const ahead = (c.y - ballPos.y) * dir
      const high = ahead > 1.5 ? (ahead - 1.5) * 0.25 : 0
      const short = d > 12 ? (d - 12) * 0.2 : 0
      score =
        lane * 1.4 +
        Math.min(free, 5) * 1.0 +
        range +
        crowd -
        high -
        short +
        keep +
        owned * 0.8 -
        dist(c, anchor) * 0.1
    } else
      score =
        lane * 0.9 +
        Math.min(free, 4) * 0.8 +
        range +
        crowd +
        forward * 1.2 +
        keep +
        owned * 0.8 -
        dist(c, anchor) * 0.15
    if (score > bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}
