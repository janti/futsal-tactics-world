/** Pass selection and interception: safe, progressive and direct passes; reading passes. */
import { coveredBaseRunner } from './team/rotationSupport'
import { isFlyingKeeper } from './team/flyingKeeper'
import { attr, clamp } from '../core/math/scalar'
import type { SeededRandom } from '../core/random/SeededRandom'
import { addScaled, dist, len, normalize, sub, type Vec2 } from '../core/math/vec2'
import { estimateTimeToReach } from '../physics/PlayerPhysics'
import { keeperRetouchBanned, laneOpenness, pressureOn } from '../physics/PassingPhysics'
import { rollingLaunchSpeed } from '../physics/BallPhysics'
import type { MatchState, PlayerState, TeamId } from '../simulation/MatchState'
import { BALL, COURT, PASS, RECEIVE } from '../simulation/SimulationConfig'
import { difficultyFor, scoringValue, spaceAhead } from './common'

/** Earliest point on the ball's path the player can reach (sampled prediction). */
/**
 * Where to meet a moving ball: the first point on its path (from the ball towards him) that he can
 * get a foot to in time. A foot reaches about half a metre, so for a ball played to him he steps
 * towards it (or stays) instead of running back along its path to where it would hit his body —
 * which made receivers back-pedal before taking the ball.
 */
export function interceptPoint(state: MatchState, p: PlayerState): Vec2 {
  return meetBall(state, p).point
}

/** Where he can meet a moving ball and when (seconds; Infinity: not before it stops, leaves or 2.5 s). */
export function meetBall(state: MatchState, p: PlayerState): { point: Vec2; time: number } {
  const ball = state.ball
  let pos = ball.pos
  let vel = ball.vel
  const h = 0.05
  const reach = 0.55
  for (let t = 0; t < 2.5; t += h) {
    const gap = dist(p.pos, pos)
    if (gap <= reach) return { point: p.pos, time: t }
    const at = addScaled(pos, normalize(sub(p.pos, pos)), reach)
    if (estimateTimeToReach(p, at) <= t) return { point: at, time: t }
    const s = len(vel)
    if (s < 0.05) return { point: pos, time: estimateTimeToReach(p, at) }
    const ns = Math.max(0, s - (BALL.rollingDecel + BALL.rollingDrag * s) * h)
    vel = { x: (vel.x / s) * ns, y: (vel.y / s) * ns }
    const next = addScaled(pos, vel, h)
    // It runs out of the court there: he goes for it as far as the line.
    if (Math.abs(next.x) > COURT.halfWidth || Math.abs(next.y) > COURT.halfLength) break
    pos = next
  }
  return { point: pos, time: Infinity }
}

/**
 * A receiver's target for a pass coming to him: the meeting point — and once he is there with the
 * ball still on its way, a step on towards it (he attacks the ball rather than standing and waiting
 * for it, which also keeps an opponent from nipping in front of him).
 */
export function receivePoint(state: MatchState, p: PlayerState): Vec2 {
  // A chip in the air (or just struck, still rising): go to where it comes down.
  const ball = state.ball
  if (ball.landing && (ball.z > 0.3 || ball.vz > 0.5)) return ball.landing
  const meet = interceptPoint(state, p)
  const toBall = sub(state.ball.pos, p.pos)
  if (dist(meet, p.pos) < 0.6 && len(toBall) > 1.6) return addScaled(p.pos, normalize(toBall), 1)
  // A man close by: he attacks the ball, aiming a little up its path rather than waiting where it
  // will come (the defender stepping in front of him won every such ball).
  if (passContested(state, p, meet)) {
    const back = dist(ball.pos, meet)
    if (back > 0.8)
      return addScaled(meet, normalize(sub(ball.pos, meet)), Math.min(RECEIVE.attack, back * 0.4))
  }
  return meet
}

/**
 * An opponent's outfield player is near enough to the receiver or his meeting point to nip in. (Not
 * in the Lab drill, and not when a marked-pass duel already gave the ball to the marker: that one
 * keeps its odds, see MARKED_PASS.)
 */
export function passContested(state: MatchState, p: PlayerState, meet: Vec2): boolean {
  const duel = state.ball.duel
  if (state.drill || (duel && duel.receiverId === p.id && !duel.receiverWins)) return false
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK') continue
    if (Math.min(dist(o.pos, meet), dist(o.pos, p.pos)) < RECEIVE.contested) return true
  }
  return false
}

/**
 * Interception of an opponent's ground pass in flight: the earliest point on the ball's path that
 * this player reaches first (with an anticipation-based read delay), before the receiver gets it.
 */
export function passInterception(state: MatchState, p: PlayerState): Vec2 | null {
  const ball = state.ball
  if (ball.mode !== 'free' || ball.intendedReceiverId === null || ball.lastTouchTeam === p.team) return null
  if (ball.z > 1.1 || len(ball.vel) < 4) return null
  const receiver = state.players[ball.intendedReceiverId]!
  if (receiver.team === p.team) return null
  const toReceiver = dist(ball.pos, receiver.pos)
  const read = Math.max(
    0,
    attr(p.profile.attributes.anticipation, 0.3, 0.08) + difficultyFor(state, p.team).readDelay,
  )
  let pos = ball.pos
  let vel = ball.vel
  let travelled = 0
  const h = 0.05
  for (let t = h; t < 2; t += h) {
    const s = len(vel)
    if (s < 0.5) break
    const ns = Math.max(0, s - 1.8 * h)
    vel = { x: (vel.x / s) * ns, y: (vel.y / s) * ns }
    pos = addScaled(pos, vel, h)
    travelled += ns * h
    if (travelled > toReceiver - 0.8) break
    // He only has to get a foot to it: reach the ball's path within about 0.6 m.
    const gap = dist(p.pos, pos)
    const reachAt = gap > 0.6 ? addScaled(pos, normalize(sub(p.pos, pos)), 0.6) : p.pos
    // Only with a clear margin: a failed attempt leaves his man free and the defence a man short.
    // Only with a margin: a failed attempt leaves his man free and the defence a man short.
    if (estimateTimeToReach(p, reachAt) + read + 0.1 <= t) return pos
  }
  return null
}

/**
 * Progressive pass: an outfield teammate clearly ahead with an open lane and space (no keeper).
 * `careful` (the build-up while the team rotates): only a clearly safe one — more space round the
 * receiver, a wider lane and no extra risk allowed for a forward ball.
 */
export function progressivePass(state: MatchState, p: PlayerState, careful = false): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  let best: PlayerState | null = null
  let bestScore = 0
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    if (coveredBaseRunner(state, t)) continue
    const progress = (t.pos.y - p.pos.y) * dir
    if (progress < 2.5) continue
    const d = dist(t.pos, p.pos)
    // (Up to 24 m, was 18: longer balls that make the defence turn. The user, 2026-12-07.)
    if (d > 24) continue
    const lane = laneOpenness(state, p.team, p.pos, t.pos)
    if (lane < (careful ? 1.1 : 0.75)) continue
    let space = Infinity
    for (const o of state.players) if (o.team !== p.team) space = Math.min(space, dist(o.pos, t.pos))
    if (space < (careful ? 2 : 1.3)) continue
    if (passInterceptable(state, p.team, p.pos, t.pos, careful ? 0.15 : FORWARD_PASS_READ)) continue
    if (crossCourtRisky(state, p.team, p.pos, t.pos)) continue
    const score =
      progress * 0.16 +
      scoringValue(state, p.team, t.pos) * 1.5 +
      Math.min(lane, 3) * 0.3 +
      Math.min(space, 4) * 0.2
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

/**
 * The vertical ball into the pivot (our most advanced player): played into his feet even with a
 * marker tight behind him — the marker cannot get to a ball played in front of the pivot, who holds it
 * up for a lay-off or turns. Needs an open lane and nobody able to step in front of him.
 */
export function pivotPass(state: MatchState, p: PlayerState, minLane = PIVOT_PASS_LANE): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  let pivot: PlayerState | null = null
  for (const t of state.players) {
    if (t.team !== p.team || t.role === 'GK' || t.offCourt) continue
    if (!pivot || (t.pos.y - pivot.pos.y) * dir > 0) pivot = t
  }
  if (!pivot || pivot.id === p.id) return null
  const progress = (pivot.pos.y - p.pos.y) * dir
  const d = dist(pivot.pos, p.pos)
  if (progress < 4 || d > 20) return null
  // Not when he is already in front of goal (a shot or the direct ball is the job then).
  if ((dir * COURT.halfLength - pivot.pos.y) * dir < 5) return null
  const along = normalize(sub(pivot.pos, p.pos))
  // A marker behind him (further along the pass line, close to him) does not cut it out.
  const behind = (o: PlayerState) => {
    const rel = sub(o.pos, pivot!.pos)
    const ahead = rel.x * along.x + rel.y * along.y
    const lat = Math.abs(rel.x * -along.y + rel.y * along.x)
    // (Right behind him only: a marker beside him steps in front of the ball.)
    return ahead > 0.2 && ahead < 2.2 && lat < 1.0
  }
  let lane = Infinity
  for (const o of state.players) {
    if (o.team === p.team || behind(o)) continue
    const rel = sub(o.pos, p.pos)
    const t = rel.x * along.x + rel.y * along.y
    if (t < 0.5 || t > d) continue
    lane = Math.min(lane, Math.abs(rel.x * -along.y + rel.y * along.x))
  }
  // Only into his feet when it is really on (else the rotation goes on until it is).
  if (lane < minLane) return null
  if (passInterceptable(state, p.team, p.pos, pivot.pos, PIVOT_PASS_READ, behind, PIVOT_PASS_ARRIVAL))
    return null
  return pivot
}

/**
 * A forward pass to a teammate who is free in a scoring position: the lane is open, the receiver has
 * space, is clearly ahead of the ball and more dangerous than the carrier. Runners moving forward with
 * space behind the defence get a through pass.
 */
export function forwardChance(
  state: MatchState,
  p: PlayerState,
): { player: PlayerState; through: boolean } | null {
  const dir = state.teams[p.team].attackDir
  const own = scoringValue(state, p.team, p.pos)
  // A defender has come across into his way: the man he left (level or a little behind is fine) is then
  // the better chance even from a spot worth a bit less.
  const goal = { x: 0, y: dir * COURT.halfLength }
  const shut =
    !state.drill &&
    dist(p.pos, goal) < 14 &&
    state.players.some(
      (o) =>
        o.team !== p.team &&
        o.role !== 'GK' &&
        dist(o.pos, p.pos) < 3 &&
        dist(o.pos, goal) < dist(p.pos, goal) - 0.3,
    )
  let best: PlayerState | null = null
  let bestScore = 0
  let bestThrough = false
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    if (coveredBaseRunner(state, t)) continue
    const progress = (t.pos.y - p.pos.y) * dir
    const support = shut && progress < 1.5
    if (progress < (shut ? -3 : 1.5)) continue
    const d = dist(t.pos, p.pos)
    if (d > 26) continue
    const lane = laneOpenness(state, p.team, p.pos, t.pos)
    if (lane < 0.8) continue
    let space = Infinity
    for (const o of state.players)
      if (o.team !== p.team && o.role !== 'GK') space = Math.min(space, dist(o.pos, t.pos))
    if (space < (support ? 2.2 : 1.2)) continue
    const danger = scoringValue(state, p.team, t.pos)
    if (danger < 0.2 || danger < (shut ? own * 0.75 : own + 0.05)) continue
    if (passInterceptable(state, p.team, p.pos, t.pos, FORWARD_PASS_READ)) continue
    const score = danger * 2 + Math.min(lane, 3) * 0.3 + Math.min(space, 4) * 0.2
    if (score > bestScore) {
      bestScore = score
      best = t
      const runningForward = t.vel.y * dir > 1.5
      bestThrough = runningForward && spaceAhead(state, t, { x: 0, y: dir }, 3)
    }
  }
  return best ? { player: best, through: bestThrough } : null
}

/**
 * Can an opponent cut out a ground pass from `from` to `to`? The ball is followed along its path (same
 * launch speed as a normal pass); an opponent intercepts if he can get a foot to a point on the path
 * (within 0.6 m) before the ball is there, allowing a short read delay. Keepers count only inside
 * their own penalty area. Used so the AI does not play loose balls through the middle.
 */
export function passInterceptable(
  state: MatchState,
  team: TeamId,
  from: Vec2,
  to: Vec2,
  read = 0.12,
  ignore?: (o: PlayerState) => boolean,
  /** The ball's speed on arrival (default: a normal pass; a firm ball into the pivot is harder). */
  arrival: number = PASS.arrivalSpeed,
): boolean {
  const d = dist(from, to)
  if (d < 1) return false
  const speed = clamp(rollingLaunchSpeed(d, arrival), PASS.minSpeed, PASS.maxSpeed)
  const dirV = normalize(sub(to, from))
  let v = speed
  let travelled = 0
  const h = 0.05
  for (let t = h; travelled < d - 0.6; t += h) {
    v = Math.max(0.5, v - (1.6 + 0.12 * v) * h)
    travelled += v * h
    const pt = addScaled(from, dirV, Math.min(travelled, d))
    for (const o of state.players) {
      if (o.team === team || ignore?.(o)) continue
      // (Lab drill: the computer's outfield defenders let passes go by.)
      if (state.drill && o.role !== 'GK' && o.id !== state.controlledId) continue
      if (o.role === 'GK' && dist(o.pos, { x: 0, y: -state.teams[o.team].attackDir * COURT.halfLength }) > 7)
        continue
      const gap = dist(o.pos, pt)
      if (gap > v * 2 + 6) continue
      // The human-controlled player reacts at once and turns and accelerates faster: give him a longer
      // reach and no read delay (otherwise the AI keeps passing straight to him).
      const human = o.id === state.controlledId
      // (Sprinting at the ball he covers more: the AI keeps clear of him then, the user 2026-12-07.)
      const reach = human ? HUMAN_READ.reach + (o.sprint ? HUMAN_READ.sprintReach : 0) : 0.6
      const reachAt = gap > reach ? addScaled(pt, normalize(sub(o.pos, pt)), reach) : o.pos
      const time = human
        ? estimateTimeToReach(o, reachAt) * HUMAN_READ.speedFactor + Math.min(read, HUMAN_READ.read)
        : estimateTimeToReach(o, reachAt) + read
      if (time <= t) return true
    }
    if (t > 3) break
  }
  return false
}

/**
 * A ball from one wing across the court to the other (the user, 2026-12-12: such balls were played
 * often and were easy to cut out): only with the lane wide open (`CROSS_COURT.lane` m) and nobody able
 * to get to it even reacting at once. Otherwise it counts as risky.
 */
export const CROSS_COURT = { dx: 10, fromWing: 3, lane: 2.2 } as const

export function crossCourtRisky(state: MatchState, team: TeamId, from: Vec2, to: Vec2): boolean {
  if (state.drill) return false
  if (Math.abs(to.x - from.x) < CROSS_COURT.dx || Math.abs(from.x) < CROSS_COURT.fromWing) return false
  if (Math.sign(to.x) === Math.sign(from.x)) return false
  return laneOpenness(state, team, from, to) < CROSS_COURT.lane || passInterceptable(state, team, from, to, 0)
}

/** A teammate near the touch line running hard towards it: a ball to him is likely to go out. */
function runningOut(t: PlayerState): boolean {
  const near = COURT.halfWidth - Math.abs(t.pos.x) < 2.2
  return near && t.vel.x * Math.sign(t.pos.x) > 2.5
}

/**
 * How the AI rates the human-controlled player when judging whether he can cut a pass out. (Was reach
 * 1.1, sprint +0.35, speed x0.72: nearly every forward ball looked cuttable, so against the human the
 * computer only circulated it at the back, 3 entries near goal in 6 min v 18 against itself; the user
 * 2026-12-12: about one shot a game.)
 */
export const HUMAN_READ = { reach: 0.85, sprintReach: 0.2, speedFactor: 0.85, read: 0 } as const

/** The ball into the pivot's feet: lane needed (m clear of the line) and the opponents' read delay. */
export const PIVOT_PASS_LANE = 1.2
export const PIVOT_PASS_READ = 0.12
/**
 * The ball into the pivot is played firmly (arriving at this speed, m/s; still a clean first touch):
 * a normal-paced ball through the middle was judged cut out nearly every time and the build-up went
 * round and round in its own half (the user, 2026-12-07).
 */
export const PIVOT_PASS_ARRIVAL = 10.5

/**
 * Forward passes into danger are allowed a little more risk than circulation passes: the opponent's
 * read delay assumed for them is longer.
 */
// (0.4, was 0.3: the user, 2026-12-07, a more direct AI that risks the ball forward.)
export const FORWARD_PASS_READ = 0.4

/**
 * An opponent stands in the way of a pass, `off` m or less from its line (the user's video, 2026-12-21:
 * the ball back or to a side played straight into a man, who had it without a fight).
 */
export function passIntoMan(state: MatchState, team: TeamId, from: Vec2, to: Vec2, off = 0.95): boolean {
  const d = dist(from, to)
  if (d < 1) return false
  const w = normalize(sub(to, from))
  return state.players.some((o) => {
    if (o.team === team || o.offCourt) return false
    const along = (o.pos.x - from.x) * w.x + (o.pos.y - from.y) * w.y
    const side = Math.abs((o.pos.x - from.x) * -w.y + (o.pos.y - from.y) * w.x)
    return along > 0.3 && along < d - 0.6 && side < off
  })
}

/**
 * No ball to a teammate nearer than this (m) in a match (the user, 2026-12-07: half-metre passes and
 * teammates running into each other). Escapes from a presser keep their own shorter limit.
 */
export const MIN_PASS = 4

/**
 * Circulation pass: the most open nearby outfield teammate (sideways or back). Never the keeper: with
 * no outfield option the carrier shields and carries; the keeper is the last resort (bestPassOption,
 * pinnedPass), not part of the circulation.
 */
export function safePassOption(
  state: MatchState,
  p: PlayerState,
  _pressure: number,
  rng: SeededRandom,
): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  let best: PlayerState | null = null
  let bestScore = -Infinity
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.offCourt) continue
    if (Math.abs(t.pos.x) < 4 && coveredBaseRunner(state, t)) continue
    // (Our flying keeper up the court is an outfield man: the ball back to him.)
    if (t.role === 'GK' && !isFlyingKeeper(state, t)) continue
    const d = dist(t.pos, p.pos)
    if (d < (state.drill ? 2.5 : MIN_PASS) || d > 16) continue
    const lane = laneOpenness(state, p.team, p.pos, t.pos)
    if (lane < 0.9) continue
    let space = Infinity
    for (const o of state.players) if (o.team !== p.team) space = Math.min(space, dist(o.pos, t.pos))
    if (space < 1.5) continue
    if (passInterceptable(state, p.team, p.pos, t.pos)) continue
    if (
      state.humanTeam !== null &&
      p.team !== state.humanTeam &&
      !state.drill &&
      passIntoMan(state, p.team, p.pos, t.pos, 0.75)
    )
      continue
    if (crossCourtRisky(state, p.team, p.pos, t.pos)) continue
    if (runningOut(t)) continue
    const progress = ((t.pos.y - p.pos.y) * dir) / 10
    const score =
      Math.min(lane, 3) +
      Math.min(space, 4) * 0.4 +
      progress * 0.4 +
      // Forward or to a side before back: back only when that is the one safe ball (or much the safer).
      // (The user, 2026-12-07: back is now clearly the last choice, and a longer ball is fine.)
      (progress > -0.2 ? Math.min(progress, 1) * 1.0 : Math.max(progress, -1) * 1.5 - 1.4) -
      Math.abs(d - 10) * 0.04 +
      rng.range(-0.1, 0.1)
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

/** Score teammates as pass targets: lane openness, forward progress, receiver space; keeper only under pressure. */
export function bestPassOption(
  state: MatchState,
  p: PlayerState,
  rng: SeededRandom,
): { player: PlayerState; score: number } | null {
  const dir = state.teams[p.team].attackDir
  const pressure = pressureOn(state, p)
  let best: PlayerState | null = null
  let bestScore = -Infinity
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.offCourt) continue
    if (Math.abs(t.pos.x) < 4 && coveredBaseRunner(state, t)) continue
    if (keeperRetouchBanned(state, t)) continue
    const d = dist(t.pos, p.pos)
    if (d < (state.drill ? 2 : MIN_PASS - 0.5) || d > 22) continue
    const open = clamp(laneOpenness(state, p.team, p.pos, t.pos), -1, 3)
    let space = Infinity
    for (const o of state.players) if (o.team !== p.team) space = Math.min(space, dist(o.pos, t.pos))
    const progress = ((t.pos.y - p.pos.y) * dir) / 10
    // The keeper only when no outfield teammate is a real option (a big penalty, smaller when pinned).
    // (Not our flying keeper in a 5 v 4: he is a man of the circulation, the user 2026-12-23.)
    const keeper = t.role === 'GK' && !isFlyingKeeper(state, t) ? -4 + pressure : 0
    // Not to a keeper out of his area with nobody pressing: missed, it rolls on to the empty goal (the
    // user's video, 2026-12-21).
    if (
      t.role === 'GK' &&
      !state.drill &&
      pressure < 0.6 &&
      !isFlyingKeeper(state, t) &&
      dist(t.pos, { x: 0, y: -dir * COURT.halfLength }) > COURT.penaltyAreaRadius
    )
      continue
    // A tightly marked receiver is a bad option even with an open lane.
    const marked = space < 1.3 ? -1.5 : 0
    // A pass an opponent can cut out is a last resort; so is one to a man running out of the court.
    const risky =
      passInterceptable(state, p.team, p.pos, t.pos) || crossCourtRisky(state, p.team, p.pos, t.pos)
        ? -2.5
        : runningOut(t)
          ? -1.5
          : 0
    const score =
      open * 0.9 +
      progress * 1.1 +
      Math.min(space, 4) * 0.3 +
      keeper +
      marked +
      risky +
      rng.range(-0.15, 0.15)
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best ? { player: best, score: bestScore } : null
}
