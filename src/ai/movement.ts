/** Steering: walking to targets, detours round goals and opponents, arrival easing. */
import { attr, clamp } from '../core/math/scalar'
import { addScaled, closestOnSegment, dist, len, normalize, sub, type Vec2 } from '../core/math/vec2'
import { routeAroundGoals } from '../physics/PlayerPhysics'
import type { MatchState, PlayerState } from '../simulation/MatchState'
import { COURT, HUMAN_DEFENCE } from '../simulation/SimulationConfig'
import { outsideClearanceArea, pressEngageDistance } from './common'
import { beatenBy, isRunningAtGoal, opponentPivot, recoverSpot, wayToGoalOpen } from './team/defending'
import { pressTriggerActive } from './team/pressing'

export function keepDistance(target: Vec2, from: Vec2, minDist: number): Vec2 {
  const d = dist(target, from)
  if (d >= minDist) return target
  const away = d > 1e-3 ? normalize(sub(target, from)) : { x: 0, y: 1 }
  return addScaled(from, away, minDist)
}

/** This defender is going with a man making a run at our goal. */
function tracksRunner(state: MatchState, p: PlayerState): boolean {
  if (p.aiMarkId === null || state.possessionTeam === p.team) return false
  return isRunningAtGoal(state, p, state.players[p.aiMarkId]!)
}

/** This defender marks their pivot (their furthest man up, ahead of the ball). */
function marksPivot(state: MatchState, p: PlayerState): boolean {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team === p.team || p.aiMarkId === null) return false
  return opponentPivot(state, p.team, owner)?.id === p.aiMarkId
}

/**
 * Containing a back-to-goal pivot near our goal: the presser this far goal-side of him (in contact,
 * so a turn brings the ball round to him). Was 1.05 m: the pivot turned on him too easily.
 */
export const BACK_CONTAIN = 0.65

export function steer(state: MatchState, p: PlayerState): void {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  const engage =
    owner !== null &&
    dist(owner.pos, { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }) <=
      pressEngageDistance(state, p.team)
  const ownGoalPos = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  // Contained until he has actually turned to face our goal (moving sideways is not yet a turn).
  const facingOurGoal =
    owner !== null &&
    (() => {
      const g = normalize(sub(ownGoalPos, owner.pos))
      return Math.cos(owner.facing) * g.x + Math.sin(owner.facing) * g.y > 0.55
    })()
  // Past him (or coming across to help): he runs to get between the carrier and our goal, round him.
  if (
    p.aiState === 'press' &&
    owner &&
    owner.team !== p.team &&
    owner.role !== 'GK' &&
    !state.drill &&
    dist(owner.pos, ownGoalPos) < 28 &&
    (beatenBy(state, p, owner)
      ? len(owner.vel) > 1.5 || dist(owner.pos, p.pos) > 1.5
      : wayToGoalOpen(state, p.team, owner) && dist(owner.pos, p.pos) > 3)
  ) {
    walkTo(p, aroundBodies(state, p, recoverSpot(state, p, owner)), true)
    // (No easing off on the way: the point moves with the carrier.)
    const l = len(p.moveIntent)
    if (l > 0.05 && beatenBy(state, p, owner)) p.moveIntent = { x: p.moveIntent.x / l, y: p.moveIntent.y / l }
    return
  }
  if (
    p.aiState === 'press' &&
    owner &&
    owner.team !== p.team &&
    owner.role !== 'GK' &&
    !facingOurGoal &&
    dist(owner.pos, ownGoalPos) < 17 &&
    dist(owner.pos, p.pos) < 3.2
  ) {
    // A pivot with his back to our goal: stop him turning. Stay tight goal-side of him, on his back
    // (`BACK_CONTAIN`; not on the ball — diving in lets him spin off), mirroring his movement so that when he turns we are
    // in front of him. He reads the way the pivot is moving and leans that way, so a feint one way
    // and a turn the other can still wrong-foot him.
    const toGoal = normalize(sub(ownGoalPos, owner.pos))
    const lk = state.drill ? 0.15 : 0.35
    const lean = { x: owner.vel.x * lk, y: owner.vel.y * lk }
    // (The Lab drill's passive defence stands off as before: it only shows the shape.)
    const off = state.drill ? 1.05 : BACK_CONTAIN
    const spot = { x: owner.pos.x + toGoal.x * off + lean.x, y: owner.pos.y + toGoal.y * off + lean.y }
    const to = sub(spot, p.pos)
    const l = len(to)
    const k = l > 0.45 ? 1 : Math.max(0.25, l / 0.45)
    p.moveIntent = l > 0.04 ? { x: (to.x / l) * k, y: (to.y / l) * k } : { x: 0, y: 0 }
    // Keeps pace when the pivot moves off (sprints when he does or when left behind).
    p.sprint = l > 1 || len(owner.vel) > 2.5
    p.faceTarget = state.ball.pos
    return
  }
  if (p.aiState === 'press' && owner && owner.team !== p.team && engage && dist(owner.pos, p.pos) < 2.2) {
    // Close to the carrier: track him every tick and step in on the ball (where it is going), so a
    // dribbler has to beat him rather than just walk round a static marker.
    // Stay goal-side: track a point between the ball and our goal, stepping onto the ball itself only
    // when right on it — a carrier driving at goal has to go through him, not past him.
    const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
    const gap = dist(state.ball.pos, p.pos)
    // Always goal-side: he steps in for the ball only from goal-side (close in); not yet goal-side —
    // the carrier level with him or past — he first gets back between the ball and our goal instead
    // of diving in, so the carrier cannot just run past him and away up the court.
    const goalSide = dist(p.pos, ownGoal) < dist(owner.pos, ownGoal) - 0.2
    // A carrier on the move: goal-side of where the ball is going, not of where it is, and no stepping
    // in at speed (the user, 2026-12-08: side to side at a sprint, the defender overplayed and he went
    // past). He stabs from there (poke.ts).
    const carrierSpeed = len(owner.vel)
    // (The human carrier only: the AI-against-AI balance stays as it was.)
    const human = owner.id === state.controlledId && owner.team === state.humanTeam && !state.drill
    // (No lead: reading the human's run he bit on the side-to-side feint, 2026-12-13; `JOCKEY_LEAD`
    // was for the human only.)
    const lead = 0
    const ballAt = addScaled(state.ball.pos, owner.vel, lead)
    // Against the human near our goal: tight in the line of the shot (`HUMAN_DEFENCE.nearPress`).
    const humanNear = human && dist(owner.pos, ownGoal) < HUMAN_DEFENCE.nearFrom
    const spot = addScaled(
      ballAt,
      normalize(sub(ownGoal, ballAt)),
      goalSide && gap < 1.3 && (!human || carrierSpeed < 3)
        ? 0.15
        : humanNear
          ? HUMAN_DEFENCE.nearPress
          : 0.8,
    )
    // Against the human further out: a little inside him too, the middle shut (`HUMAN_DEFENCE.inside`).
    if (human && !humanNear)
      spot.x -= Math.sign(ballAt.x) * Math.min(HUMAN_DEFENCE.inside, Math.abs(ballAt.x))
    const to = sub(spot, p.pos)
    // Jockey (a little slower than full pace) only while the carrier is nearly still; when he drives
    // on, keep pace with him (sprinting if he does or gets away), so he cannot just run past.
    const k =
      carrierSpeed < 2.5
        ? attr((p.profile.attributes.tackling + p.profile.attributes.agility) / 2, 0.78, 0.98)
        : 1
    p.moveIntent = len(to) > 0.05 ? { x: normalize(to).x * k, y: normalize(to).y * k } : { x: 0, y: 0 }
    p.sprint = owner.sprint
    p.faceTarget = state.ball.pos
    // Against the human he never turns his back on him: going away from the ball he backpedals.
    const toBall = sub(state.ball.pos, p.pos)
    if (human && p.moveIntent.x * toBall.x + p.moveIntent.y * toBall.y < 0) {
      const l = len(p.moveIntent)
      if (l > HUMAN_DEFENCE.backpedal) {
        const f = HUMAN_DEFENCE.backpedal / l
        p.moveIntent = { x: p.moveIntent.x * f, y: p.moveIntent.y * f }
      }
    }
    return
  }
  const d = dist(p.aiTarget, p.pos)
  // In a counter-attack against us, and right after losing the ball, everybody sprints back to his man.
  const recovering = p.aiState === 'cover' && (state.defTransition[p.team] || p.aiRecoverTimer > 0) && d > 1.5
  // Getting free: a supporting player sprints into space when his spot is a few metres away.
  const showing = p.aiState === 'support' && d > 2.5
  const urgent =
    p.aiState === 'chase' ||
    p.aiState === 'intercept' ||
    p.aiState === 'run' ||
    (p.aiState === 'twoVone' && d > 1.2) ||
    // A marker left behind by his man (a run, a change of pace) sprints to get back to him; their
    // pivot's marker stays right with him (the pass into the pivot is the one to stop).
    (p.aiState === 'cover' && d > (marksPivot(state, p) || tracksRunner(state, p) ? 0.8 : 2)) ||
    // Pressers sprint in (from 1.8 m; was 2.5 m: too much time on the ball) but not over the last metre — arriving
    // at full speed, the carrier just goes past.
    (p.aiState === 'press' &&
      (d > (state.drill ? 2.5 : 1.8) || (d > 1.2 && pressTriggerActive(state, p.team)))) ||
    d > 5 ||
    recovering ||
    showing
  // A marker whose spot is on the far side of an opponent goes round him (to get goal-side of his
  // man) instead of walking into his back.
  // Goal clearance: stay out of the clearing team's penalty area (a keeper stays in his own).
  const legal =
    state.clearance && !(p.role === 'GK' && p.team === state.clearance.team)
      ? outsideClearanceArea(state, p.aiTarget)
      : p.aiTarget
  // A runner goes round the man in his way too, not into his back.
  const target =
    p.aiState === 'cover' || p.aiState === 'press' || (p.aiState === 'run' && !state.drill)
      ? aroundBodies(state, p, legal)
      : legal
  walkTo(p, target, urgent)
  if (p.aiState === 'press' && d < 1.5) {
    const ease = state.drill ? 0.6 : 0.8
    p.moveIntent = { x: p.moveIntent.x * ease, y: p.moveIntent.y * ease }
  }
  // Watch the ball while positioning or close to the play; on a longer run face where you are going
  // (no long sideways or backwards runs).
  if (p.aiState !== 'chase' && (d < 3 || dist(p.pos, state.ball.pos) < 4)) p.faceTarget = state.ball.pos
}

/** Detour point round the first opponent standing in the way to `target` (else `target`). */
function aroundBodies(state: MatchState, p: PlayerState, target: Vec2): Vec2 {
  const to = sub(target, p.pos)
  if (len(to) < 0.3) return target
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK') continue
    if (dist(o.pos, p.pos) > 4) continue
    const { point, t } = closestOnSegment(p.pos, target, o.pos)
    if (t <= 0.02 || t >= 0.98 || dist(point, o.pos) > 0.75) continue
    // Pass on the side that makes the shorter way round (stable from tick to tick).
    const n = normalize(to)
    const left = addScaled(o.pos, { x: -n.y, y: n.x }, 1.0)
    const right = addScaled(o.pos, { x: n.y, y: -n.x }, 1.0)
    const via = (w: Vec2) => dist(p.pos, w) + dist(w, target)
    return via(left) <= via(right) ? left : right
  }
  return target
}

/** Arrival steering: full intent far away, easing in within 1.5 m, idle inside 0.15 m. */
export function walkTo(p: PlayerState, target: Vec2, sprint: boolean): void {
  // Never try to walk through a goal: head for the detour point first.
  const waypoint = routeAroundGoals(p.pos, target)
  if (waypoint !== target) {
    p.moveIntent = normalize(sub(waypoint, p.pos))
    p.sprint = sprint
    return
  }
  const to = sub(target, p.pos)
  const d = len(to)
  if (d < 0.15) {
    p.moveIntent = { x: 0, y: 0 }
    p.sprint = false
    return
  }
  const mag = clamp(d / 1.5, 0, 1)
  const n = normalize(to)
  p.moveIntent = { x: n.x * mag, y: n.y * mag }
  p.sprint = sprint
}
