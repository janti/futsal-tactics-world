/** Goalkeeper positioning, saves movement, claiming and distribution. */
import { attr, clamp } from '../../core/math/scalar'
import type { SeededRandom } from '../../core/random/SeededRandom'
import { addScaled, closestOnSegment, dist, len, normalize, sub, type Vec2 } from '../../core/math/vec2'
import { estimateTimeToReach } from '../../physics/PlayerPhysics'
import {
  keeperRetouchBanned,
  laneOpenness,
  predictPassTarget,
  pressureOn,
} from '../../physics/PassingPhysics'
import { rollingLaunchSpeed } from '../../physics/BallPhysics'
import type { MatchState, PlayerState } from '../../simulation/MatchState'
import { BALL, COURT, PASS, PLAYER, POST_X, SCREEN, THROW, TOUCH } from '../../simulation/SimulationConfig'
import type { AIActions } from '../common'
import { walkTo } from '../movement'
import { TWO_V_ONE, twoVersusOne } from '../team/defending'
import { interceptPoint, passInterceptable } from '../passing'
import { flyingShapeSpot, isFlyingKeeper, powerPlayCirculation } from '../team/flyingKeeper'
import { isBreakaway } from './carrier'

/**
 * Keeper coming off his line against a free shooting chance (metres off the line). The user,
 * 2026-12-13: right out at the shooter to block the shot, not just the angle: up to `max` m out,
 * `standOff` m from the shooter (was 2.8 m out at most; the area's edge, 1.7 m off him, was a wall:
 * breakaways 1 goal in 40, the user chose the middle ground).
 */
export const KEEPER_OUT = { max: 4, standOff: 2.6 } as const

/**
 * A pass to him passing within `reach` m of him in less than `base` s + `perMetre` s a metre he is off its
 * line: he steps across until he is `on` m off it.
 */
export const KEEPER_LINE = { reach: 2.5, on: 0.4, base: 0.25, perMetre: 0.35 } as const

/** Share of the way out the keeper goes for a shooter at `at`: all of it in front of goal, less on an
 * angle (from |x| 3 m down to 0.4 at 7 m: the near post stays covered). */
function centralOut(at: Vec2): number {
  return clamp(1 - ((Math.abs(at.x) - 3) / 4) * 0.6, 0.4, 1)
}

/**
 * One on one (the user, 2026-12-11: the keeper never came out): an opponent through on goal (no
 * outfield defender goal-side, no second attacker up with him) inside `from` m, chased or not, the
 * keeper comes out on the line to the ball: `base` m plus `perMetre` for every metre the carrier is
 * inside `closeFrom` m, at most `max` m off his line and never nearer him than `standOff` m (further
 * out, measured, the 1 v 1 finishing rate fell from about 53 % to 25-35 %). A ball more than `rushBall`
 * m off the carrier's feet, in front of him, he rushes out to smother.
 * (Tried and dropped: holding his depth on a shot instead of dropping back to 1.6 m, and a step forward
 * to 2 m on shots from beyond 10 m: AI vs AI goals rose from about 10.5 to 13 a side per 36 min.)
 */
export const KEEPER_ONE_V_ONE = {
  from: 14,
  closeFrom: 13,
  base: 0.9,
  perMetre: 0.22,
  /** (2.8 until 2026-12-13: further out against a free chance, the user.) */
  max: 4,
  standOff: 2.6,
  rushBall: 0.9,
} as const

/**
 * A ball off his own side (a teammate's deflection, his own parry) rolling over his goal line, wide of
 * the posts by up to `wide` m or into the goal: the keeper goes for it to keep it in (no corner), when
 * he can get to a point on its path before the line (`slack` s late at most) and no opponent is first.
 */
export const KEEPER_KEEP_IN = { wide: 3, slack: 0.15 } as const

/**
 * Keeper up the court while his team has the ball in the opponents' half: this far from his goal line
 * (metres; `near` with the ball just over halfway, `far` with it deep), following the ball across a
 * little. When the ball is lost he goes back to his goal (angle positioning, sprinting).
 */
export const KEEPER_HIGH = { near: 6, far: 10, follow: 0.15, width: 3 } as const

/** The keeper's team has the ball in the opponents' half: on a teammate's feet or a pass between them. */
export function teamAttackingHigh(state: MatchState, keeper: PlayerState): boolean {
  if (state.phase !== 'play') return false
  const ball = state.ball
  const dir = state.teams[keeper.team].attackDir
  if (dir * ball.pos.y <= 0) return false
  const mate = (id: number | null) =>
    id !== null && id !== keeper.id && state.players[id]!.team === keeper.team
  return ball.ownerId !== null ? mate(ball.ownerId) : ball.mode === 'free' && mate(ball.intendedReceiverId)
}

/**
 * A free shooting chance for `shooter` at the goal `goal`: inside 13 m (and not right on top of the
 * keeper), not under pressure and no outfield defender in the way to goal.
 */
export function freeShootingChance(state: MatchState, shooter: PlayerState, goal: Vec2): boolean {
  const d = dist(shooter.pos, goal)
  if (d > 13 || d < 3.5 || Math.abs(shooter.pos.x) > 7.5) return false
  if (pressureOn(state, shooter) > 0.3) return false
  for (const o of state.players) {
    if (o.team === shooter.team || o.role === 'GK') continue
    const { point } = closestOnSegment(shooter.pos, goal, o.pos)
    if (dist(point, o.pos) < 1.6) return false
  }
  return true
}

/**
 * (The user, 2026-12-13.) A pass to an opponent who will have a free shot (the ball to the back post,
 * say) inside `from` m: the keeper sets himself (sprinting) on the angle of the man receiving it, not
 * of the ball (a pass of `passFrom` m or more: a short square in a 2 v 0 he cannot get across to;
 * measured, coming off the line as well turned 82 % of 2 v 0 goals into 56 %). And 2 v 1: with
 * no defender between him and the carrier (none within `clear` m of the line between them), he comes
 * out to meet the carrier from `twoVOneFrom` m (up to the edge of the area) while our defender takes
 * the free man.
 */
/**
 * (The user, 2026-12-16, X1 branch.) A ball an opponent carrier has let run more than `beyondReach` m (0.2 took his own sprint touches in a
 * 2 v 0: 80 % goals instead of 82+)
 * past his touch reach, or a loose ball rolling faster than `rolling` m/s, is claimed by the keeper
 * when he meets it in his area and gets to where he meets it
 * `margin` s before anybody else (won cleanly, not poked loose). A ball played across in front of goal
 * (`crossFrom` m or more, as `KEEPER_CLOSE.passFrom`: a short square in a 2 v 0 stays a goal, to an opponent inside `KEEPER_CLOSE.from` m, or a loose one going across
 * within `KEEPER_CLOSE.from` m) has the keeper sprint onto the angle of where it is going, not stay
 * on the angle of where it was played from (`lead` s ahead for a loose one).
 */
export const KEEPER_CLAIM = { beyondReach: 0.8, margin: 0.2, crossFrom: 6, lead: 0.35, rolling: 2 } as const

export const KEEPER_CLOSE = { from: 11, passFrom: 6, clear: 1.2, twoVOneFrom: 8, inTime: 0.8 } as const

/**
 * One of the keeper's outfield men stands between `man` and the goal, or can get goal-side of him
 * (1 m in front of him, towards the goal) within `KEEPER_CLOSE.inTime` s: the keeper then stays on
 * his angle instead of coming out (the user, 2026-12-13).
 */
function defenderCovers(state: MatchState, gk: PlayerState, man: PlayerState, goal: Vec2): boolean {
  const block = addScaled(man.pos, normalize(sub(goal, man.pos)), 1)
  for (const q of state.players) {
    if (q.team !== gk.team || q.role === 'GK' || q.offCourt) continue
    const { point } = closestOnSegment(man.pos, goal, q.pos)
    if (dist(point, q.pos) < KEEPER_CLOSE.clear && dist(q.pos, goal) < dist(man.pos, goal)) return true
    if (estimateTimeToReach(q, block) < KEEPER_CLOSE.inTime) return true
  }
  return false
}

/**
 * Narrowing the angle (the user, 2026-12-16: "he stays on his line and they shoot past him; with none
 * of ours in between he should come out further and cover as much of the goal as he can"): their man on
 * the ball inside `from` m with no outfield man of the keeper's in the shooting triangle (shooter to
 * the posts, `margin` m wider) comes out up to `max` m, never nearer him than `standOff` m.
 */
export const KEEPER_ANGLE = { from: 13, max: 5, standOff: 2.3, margin: 0.4 } as const

/** None of the keeper's outfield men stands in the triangle from `shooter` to the posts. */
function shotTriangleOpen(state: MatchState, gk: PlayerState, shooter: PlayerState, goal: Vec2): boolean {
  const a1 = Math.atan2(goal.y - shooter.pos.y, POST_X - shooter.pos.x)
  const a2 = Math.atan2(goal.y - shooter.pos.y, -POST_X - shooter.pos.x)
  const mid = Math.atan2(Math.sin(a1) + Math.sin(a2), Math.cos(a1) + Math.cos(a2))
  const half = Math.abs(Math.atan2(Math.sin(a1 - a2), Math.cos(a1 - a2))) / 2
  for (const q of state.players) {
    if (q.team !== gk.team || q.role === 'GK' || q.offCourt || q.sentOff) continue
    const d = dist(q.pos, shooter.pos)
    if (d < 0.3 || dist(q.pos, goal) > dist(shooter.pos, goal)) continue
    const a = Math.atan2(q.pos.y - shooter.pos.y, q.pos.x - shooter.pos.x)
    const off = Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid)))
    // (Within the triangle, widened by `margin` m at his distance: a leg out blocks it.)
    if (off < half + Math.atan2(KEEPER_ANGLE.margin, d)) return false
  }
  // A second attacker of theirs up with him and unmarked: a square ball would beat a keeper out.
  for (const o of state.players) {
    if (o.team !== shooter.team || o.id === shooter.id || o.role === 'GK' || o.offCourt) continue
    if (dist(o.pos, goal) > dist(shooter.pos, goal) + 2) continue
    let marked = false
    for (const q of state.players)
      if (q.team === gk.team && q.role !== 'GK' && !q.offCourt && dist(q.pos, o.pos) < 1.5) marked = true
    if (!marked) return false
  }
  return true
}

/** No outfield defender of the keeper's within `KEEPER_CLOSE.clear` m of the line from him to `to`. */
function nobodyBetween(state: MatchState, gk: PlayerState, to: PlayerState): boolean {
  for (const q of state.players) {
    if (q.team !== gk.team || q.id === gk.id || q.offCourt) continue
    const { point } = closestOnSegment(gk.pos, to.pos, q.pos)
    if (dist(point, q.pos) < KEEPER_CLOSE.clear && dist(q.pos, to.pos) > 0.6) return false
  }
  return true
}

/** Seconds (of the four) a keeper with the ball in his hands waits while every throw is risky. */
export const KEEPER_WAIT_FOR_OPTION = 2.5

export function goalkeeperBehaviour(
  state: MatchState,
  p: PlayerState,
  actions: AIActions,
  rng: SeededRandom,
  dt: number,
  decide: boolean,
): void {
  const dir = state.teams[p.team].attackDir
  const goalLineY = -dir * COURT.halfLength
  const goal = { x: 0, y: goalLineY }
  const ball = state.ball
  // Watch the ball — but never turn his back on the court for a ball behind him (in the net, past
  // the line): he keeps facing out.
  p.faceTarget =
    (ball.pos.y - p.pos.y) * dir > -0.3 ? ball.pos : { x: ball.pos.x * 0.5, y: p.pos.y + dir * 6 }

  if (ball.ownerId === p.id) {
    p.aiState = 'distribute'
    p.aiHoldTimer += dt
    p.moveIntent = { x: 0, y: 0 }
    // With the ball at the feet (back pass) the keeper is an outfield player: release it quickly
    // under pressure. With the ball in the hands there is no rush.
    const pressured = !ball.inHands && pressureOn(state, p) > 0.35
    const holdTime = ball.inHands ? 0.9 : pressured ? 0.25 : 0.6
    if (decide && p.aiHoldTimer > holdTime) {
      let best: PlayerState | null = null
      let bestScore = -Infinity
      let bestRisky = false
      const circ = powerPlayCirculation(state, p)
      for (const t of state.players) {
        if (t.team !== p.team || t.id === p.id || t.offCourt) continue
        const open = clamp(laneOpenness(state, p.team, p.pos, t.pos), 0, 3)
        // Never throw or pass to a teammate an opponent can cut off: along the floor the ball's path,
        // for an arced throw the place where it comes down (he must get there first).
        const groundCut = passInterceptable(state, p.team, p.pos, t.pos)
        const arced = ball.inHands && (dist(t.pos, p.pos) > 8.5 || groundCut)
        const risky = (arced ? lobContested(state, p, t) : groundCut) ? -3 : 0
        // A short ball to a teammate about to be pressed near our goal is a gift: prefer one with time.
        let pressed = 0
        if (dist(t.pos, goal) < 13)
          for (const o of state.players)
            if (o.team !== p.team && dist(o.pos, t.pos) < (o.id === state.controlledId ? 5 : 4))
              pressed = -1.5
        // (5 v 4: a man who has not had the ball yet in the circulation, PP_CIRCULATION.)
        const fresh = circ && !circ.done && !circ.touched.includes(t.id) ? 0.8 : 0
        const score = open + risky + pressed + fresh + rng.range(0, 0.4) - dist(t.pos, p.pos) / 20
        if (score > bestScore) {
          bestScore = score
          best = t
          bestRisky = risky < 0
        }
      }
      // Ball in the hands and every throw one an opponent can cut out (teammates still recovering, e.g.
      // after a rotation up the court): wait for somebody to get free — well within the four seconds.
      if (ball.inHands && bestRisky && ball.handsTimer < KEEPER_WAIT_FOR_OPTION) return
      // A throw beyond a few metres, or one an opponent could cut out along the floor, goes in an arc.
      // (Not with the flying keeper on: the 5 v 4 starts with a ball along the floor.)
      const lob =
        best !== null &&
        ball.inHands &&
        !isFlyingKeeper(state, p) &&
        (dist(best.pos, p.pos) > 8.5 || passInterceptable(state, p.team, p.pos, best.pos))
      if (best && lob) {
        actions.lobThrow(p, best, lobApex(dist(best.pos, p.pos)))
      } else if (best && ball.inHands) {
        // From the hands: the same controlled throw a human keeper makes (aim at where the receiver
        // will be; bowl short throws, throw long ones overarm).
        const target = predictPassTarget(p, best, false, state.teams[p.team].attackDir)
        const d = dist(target, p.pos)
        const wanted = clamp(rollingLaunchSpeed(d, PASS.arrivalSpeed), THROW.minSpeed, THROW.maxSpeed[1])
        const maxSpeed = attr(p.profile.attributes.throwing, THROW.maxSpeed[0], THROW.maxSpeed[1])
        const power = clamp((wanted - THROW.minSpeed) / (maxSpeed - THROW.minSpeed), 0.15, 1)
        // (A throw that would go overarm is sized as an arc for the distance, not a rolling ball's speed
        // thrown in the air; a flying keeper bowls it along the floor.)
        if (power <= THROW.overarmPower) actions.throwBall(p, sub(target, p.pos), power)
        else if (isFlyingKeeper(state, p)) actions.throwBall(p, sub(target, p.pos), THROW.overarmPower)
        else actions.lobThrow(p, best, lobApex(d))
      } else if (best && bestScore < -1 && isFlyingKeeper(state, p) && !pressured && p.aiHoldTimer < 2.5) {
        // A flying keeper with every ball risky: he carries it up towards his spot a moment (a lane
        // opens) - no chip; after that the best ball along the floor.
        const spot = flyingShapeSpot(state, p)
        if (spot && dist(spot, p.pos) > 1) {
          const to = normalize(sub(spot, p.pos))
          p.moveIntent = { x: to.x * 0.6, y: to.y * 0.6 }
        }
        return
      } else if (best && bestScore < -1 && !isFlyingKeeper(state, p)) {
        // (Not as a flying keeper in a 5 v 4: the ball stays on the floor there. The user, 2026-12-08.)
        // At his feet with every short ball one an opponent can cut out: dink it over the presser
        // towards the furthest teammate rather than give it away in front of goal.
        let far = best
        for (const t of state.players)
          if (t.team === p.team && t.id !== p.id && dist(t.pos, p.pos) > dist(far.pos, p.pos)) far = t
        actions.chip(p, sub(far.pos, p.pos), 0.6)
      } else if (best) {
        // Ball at the feet (back pass): played like an outfield player.
        actions.pass(p, sub(best.pos, p.pos), false, best)
      }
    }
    return
  }

  // A teammate's pass to the keeper: come to meet it like an outfield player instead of waiting on
  // the line. Sprint when an opponent could get there first, otherwise move up at running pace.
  // Always, anywhere on the court: a ball played to him is met even when taking it is an illegal
  // second possession (the simulation then gives the opponents an indirect free kick).
  if (ball.mode === 'free' && ball.intendedReceiverId === p.id && ball.lastTouchTeam === p.team) {
    p.aiState = 'receive'
    // The ball coming past him a step to the side: across onto its line at once, at full pace (the user's
    // video, 2026-12-21: he eased along beside a firm back pass and it rolled on towards his goal).
    const pace = len(ball.vel)
    if (!state.drill && ball.z < 0.3 && pace > 1) {
      const line = { x: ball.vel.x / pace, y: ball.vel.y / pace }
      const rel = sub(p.pos, ball.pos)
      const along = rel.x * line.x + rel.y * line.y
      const across = sub(addScaled(ball.pos, line, along), p.pos)
      const off = len(across)
      // (With time in hand he comes to meet it instead, below.)
      const soon = along / pace < KEEPER_LINE.base + off * KEEPER_LINE.perMetre
      if (along > 0 && soon && off > KEEPER_LINE.on && off < KEEPER_LINE.reach) {
        p.moveIntent = { x: across.x / off, y: across.y / off }
        p.sprint = true
        p.faceTarget = ball.pos
        return
      }
    }
    let meet = interceptPoint(state, p)
    // From his own half not beyond the halfway line (a flying keeper, or one already up in the
    // opponents' half, goes anywhere).
    if (dir * meet.y > -0.5 && dir * p.pos.y <= 0 && !isFlyingKeeper(state, p))
      meet = { x: meet.x, y: -dir * 0.5 }
    const myT = estimateTimeToReach(p, meet)
    let oppT = Infinity
    for (const o of state.players) if (o.team !== p.team) oppT = Math.min(oppT, estimateTimeToReach(o, meet))
    walkTo(p, meet, oppT < myT + 0.8 || dist(meet, p.pos) > 4)
    p.faceTarget = ball.pos
    return
  }

  // Flying keeper (5 v 4): up to his spot in the shape, at the bottom on the left (flyingKeeper.ts).
  const fly = flyingShapeSpot(state, p)
  if (fly) {
    p.aiState = 'support'
    walkTo(p, fly, dist(fly, p.pos) > 4)
    return
  }

  // Shot or fast ball heading at goal: get across into its path at the keeper's current depth.
  // Reaction delay: the keeper only starts to move across once he has read the shot.
  const reaction = attr(
    p.profile.attributes.reflexes,
    PLAYER.goalkeeperReaction[0],
    PLAYER.goalkeeperReaction[1],
  )
  // A screened shot is seen late.
  const screenDelay = ball.isShot ? ball.shotScreen * SCREEN.reactionDelay : 0
  // Lab drill: the practice keeper reacts a little later and stays on his line (below).
  const practice = state.drill && p.id !== state.controlledId
  const reacted = state.time - ball.kickTime >= reaction + screenDelay + (practice ? 0.15 : 0)
  const threat =
    ball.mode === 'free' && ball.lastTouchTeam !== p.team && reacted
      ? predictGoalThreat(ball, goalLineY, p)
      : null
  // (The practice keeper is set when the shot is struck: he does not walk across with the ball.)
  if (practice && ball.isShot && ball.mode === 'free' && ball.lastTouchTeam !== p.team) {
    p.aiState = 'position' // (standing: no diving reach)
    p.moveIntent = { x: 0, y: 0 }
    return
  }
  // (A ball that is no shot and that he gets to first he comes out and takes, rather than wait for it.)
  const early = threat && !ball.isShot ? claimPoint(state, p, goal, practice) : null
  if (early) {
    p.aiState = 'claim'
    walkTo(p, early, true)
    p.faceTarget = null
    return
  }
  if (threat) {
    p.aiState = 'save'
    walkTo(p, threat, true)
    return
  }

  // A ball off our side rolling over the goal line (a corner) or into the goal: go and keep it in.
  if (!practice && ball.mode === 'free' && ball.lastTouchTeam === p.team && !keeperRetouchBanned(state, p)) {
    const keep = keepInPoint(state, p, goalLineY)
    if (keep) {
      p.aiState = 'claim'
      walkTo(p, keep, true)
      p.faceTarget = null
      return
    }
  }

  // Claim loose balls in the penalty area when the keeper gets there first (unless the
  // second-possession rule forbids him to play it again).
  // (The practice keeper leaves the attackers' passes alone.)
  const claim = claimPoint(state, p, goal, practice)
  if (claim) {
    p.aiState = 'claim'
    walkTo(p, claim, true)
    p.faceTarget = null
    return
  }

  // 2 v 1 at the arc: our defender takes the second attacker, so the keeper comes out (up to the
  // edge of the area) on the line to the ball to block the shot.
  const twoV1 = twoVersusOne(state, p.team)
  if (
    !practice &&
    twoV1 &&
    twoV1.carrierToGoal <= Math.max(TWO_V_ONE.markDistance, KEEPER_CLOSE.twoVOneFrom) &&
    ball.ownerId === twoV1.carrier.id &&
    nobodyBetween(state, p, twoV1.carrier)
  ) {
    p.aiState = 'position'
    const n = normalize(sub(twoV1.carrier.pos, goal))
    const out = Math.min(COURT.penaltyAreaRadius - 0.3, twoV1.carrierToGoal - 1.6)
    walkTo(p, addScaled(goal, n, Math.max(1, out)), true)
    return
  }

  // The practice keeper (Lab drill) stands on his line, near the middle, following the ball a little.
  if (practice && ball.lastTouchTeam !== p.team) {
    p.aiState = 'position'
    walkTo(p, { x: clamp(ball.pos.x * 0.12, -0.4, 0.4), y: goalLineY + dir * 0.4 }, false)
    return
  }

  // Our attack in their half: the keeper stands up the court, 6-10 m out (back to goal on a loss).
  if (!practice && teamAttackingHigh(state, p)) {
    p.aiState = 'position'
    const deep = clamp((dir * ball.pos.y) / COURT.halfLength, 0, 1)
    const out = KEEPER_HIGH.near + (KEEPER_HIGH.far - KEEPER_HIGH.near) * deep
    const x = clamp(ball.pos.x * KEEPER_HIGH.follow, -KEEPER_HIGH.width, KEEPER_HIGH.width)
    const target = { x, y: goalLineY + dir * out }
    walkTo(p, target, false)
    return
  }

  // Angle positioning: on the bisector of the angle the ball sees between the posts (on an angled
  // ball this is towards the near post, so the near post is covered), a little off the line.
  p.aiState = 'position'
  // A pass to an opponent who will be free to shoot: the angle of the man receiving it (`KEEPER_CLOSE`).
  const recv =
    !practice && ball.ownerId === null && ball.mode === 'free' && ball.intendedReceiverId !== null
      ? state.players[ball.intendedReceiverId]!
      : null
  const toFree =
    recv &&
    recv.team !== p.team &&
    recv.role !== 'GK' &&
    dist(recv.pos, goal) < KEEPER_CLOSE.from &&
    dist(recv.pos, ball.pos) >= KEEPER_CLOSE.passFrom &&
    freeShootingChance(state, recv, goal)
      ? recv
      : null
  // A ball across in front of goal (`KEEPER_CLAIM`): onto the angle of where it is going, at a sprint,
  // also when the man it goes to is marked (only a free man draws him off his line, above).
  const crossTo =
    recv &&
    recv.team !== p.team &&
    recv.role !== 'GK' &&
    dist(recv.pos, goal) < KEEPER_CLOSE.from &&
    dist(recv.pos, ball.pos) >= KEEPER_CLAIM.crossFrom
      ? recv.pos
      : null
  const looseAcross =
    !practice &&
    !crossTo &&
    ball.ownerId === null &&
    ball.mode === 'free' &&
    !ball.isShot &&
    ball.lastTouchTeam !== p.team &&
    len(ball.vel) > 3 &&
    dist(ball.pos, goal) < KEEPER_CLOSE.from
      ? addScaled(ball.pos, ball.vel, KEEPER_CLAIM.lead)
      : null
  const across = crossTo ?? looseAcross
  const aim = toFree ? toFree.pos : (across ?? ball.pos)
  const toBall = sub(aim, goal)
  const db = len(toBall)
  let depth = clamp(0.5 + db * 0.07, 0.6, 2.2)
  // A free shooting chance (carrier unpressed, nobody in the way, inside 13 m): come off the line to
  // narrow the angle — measured, never closer than 2.6 m to the shooter, walking rather than rushing,
  // so a well-placed shot can still beat him.
  const shooter = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  let narrowing = false
  if (shooter && !practice && !ball.inHands && oneOnOne(state, p, shooter, goal, db)) {
    // Through on goal: out to meet him, or straight at a ball he has knocked too far ahead.
    const ballOff = dist(ball.pos, shooter.pos)
    if (ballOff > KEEPER_ONE_V_ONE.rushBall && dist(ball.pos, goal) < db) {
      p.aiState = 'claim'
      walkTo(p, ball.pos, true)
      p.faceTarget = null
      return
    }
    // Further out the closer he comes (he closes him down), never nearer him than `standOff`.
    const out = Math.min(
      KEEPER_ONE_V_ONE.max * centralOut(aim),
      KEEPER_ONE_V_ONE.base + (KEEPER_ONE_V_ONE.closeFrom - db) * KEEPER_ONE_V_ONE.perMetre,
      db - KEEPER_ONE_V_ONE.standOff,
    )
    if (out > depth && !defenderCovers(state, p, shooter, goal)) {
      depth = out
      narrowing = true
    }
  } else if (
    toFree ||
    (shooter &&
      shooter.team !== p.team &&
      shooter.role !== 'GK' &&
      !ball.inHands &&
      !practice &&
      freeShootingChance(state, shooter, goal))
  ) {
    const out = Math.min(KEEPER_OUT.max * centralOut(aim), db - KEEPER_OUT.standOff)
    if (out > depth && !defenderCovers(state, p, toFree ?? shooter!, goal)) {
      depth = out
      narrowing = true
    }
  }
  // Their man on the ball with nobody of ours in the shooting triangle: out to narrow it (`KEEPER_ANGLE`).
  if (
    shooter &&
    shooter.team !== p.team &&
    shooter.role !== 'GK' &&
    !ball.inHands &&
    !practice &&
    db < KEEPER_ANGLE.from &&
    shotTriangleOpen(state, p, shooter, goal)
  ) {
    const out = Math.min(KEEPER_ANGLE.max * centralOut(aim), db - KEEPER_ANGLE.standOff)
    if (out > depth) {
      depth = out
      narrowing = true
    }
  }
  const n = db > 1e-3 ? normalize(toBall) : { x: 0, y: dir }
  const depthY = Math.max(0.35, Math.abs(n.y * depth))
  let tx = goal.x + n.x * depth
  const u1 = normalize(sub({ x: POST_X, y: goalLineY }, aim))
  const u2 = normalize(sub({ x: -POST_X, y: goalLineY }, aim))
  const bis = normalize({ x: u1.x + u2.x, y: u1.y + u2.y })
  const planeY = goalLineY + dir * depthY
  if (Math.abs(bis.y) > 0.05) {
    const t = (planeY - aim.y) / bis.y
    if (t > 0) tx = aim.x + bis.x * t
  }
  // (Further out he may stand wider than the posts: he is on the line to the ball.)
  const wide = POST_X - 0.3 + Math.max(0, depth - 2.2) * 0.6
  const target = { x: clamp(tx, -wide, wide), y: planeY }
  walkTo(p, target, toFree !== null || across !== null || dist(target, p.pos) > (narrowing ? 2.5 : 1.2))
}

/**
 * Claim loose balls in the penalty area when the keeper gets there first (unless the second-possession
 * rule forbids him to play it again): where he goes for it, or null.
 */
function claimPoint(state: MatchState, p: PlayerState, goal: Vec2, practice: boolean): Vec2 | null {
  const ball = state.ball
  // (A shot is saved, not claimed: he must not set off out to it before he has read it.)
  if (ball.isShot) return null
  // Also a ball an opponent has let run away from him (out of his reach) into the area: the keeper takes
  // it if he gets to where he meets it first (`KEEPER_CLAIM`; the user, 2026-12-16, X1 branch).
  const carrier = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  const runaway =
    !practice &&
    carrier !== null &&
    carrier.team !== p.team &&
    !ball.inHands &&
    dist(carrier.pos, ball.pos) > TOUCH.reach[1] + KEEPER_CLAIM.beyondReach
  // (A rolling ball is judged where he meets it, not where it is now: an attacker beside a ball rolling
  // on into the area is not first to it.)
  // (A pass is judged as before, where the ball is: a square in a 2 v 0 is not cut out.)
  const rollingLoose = ball.intendedReceiverId === null && len(ball.vel) > KEEPER_CLAIM.rolling
  const meetAt = runaway || rollingLoose ? interceptPoint(state, p) : ball.pos
  // Out of his area to a ball played (or knocked on) in behind towards his goal (`KEEPER_SWEEP`).
  const sweep = sweepPoint(state, p, goal, practice, runaway)
  if (sweep) return sweep
  if (
    (ball.mode === 'free' || runaway) &&
    !(practice && ball.lastTouchTeam !== p.team) &&
    !keeperRetouchBanned(state, p) &&
    dist(meetAt, goal) < COURT.penaltyAreaRadius + 0.5
  ) {
    const myT = estimateTimeToReach(p, meetAt)
    let oppT = Infinity
    for (const o of state.players)
      if (o.team !== p.team) oppT = Math.min(oppT, estimateTimeToReach(o, meetAt))
    if (myT < oppT - (runaway ? KEEPER_CLAIM.margin : 0.1)) return interceptPoint(state, p)
  }
  return null
}

/**
 * The keeper as a sweeper (the user, 2026-12-16): a ball of theirs in behind, a through pass or one
 * knocked on by its carrier, rolling towards his goal: he comes out of his area for it if he meets it
 * within `range` m of the goal at least `margin` s before any of theirs and no outfield man of his own
 * gets there sooner. (Inside the area `claimPoint`'s own rule is kept.)
 */
export const KEEPER_SWEEP = { range: 15, margin: 0.5, towards: 0.5 } as const

/** Where the keeper sweeps up a ball in behind outside his area (`KEEPER_SWEEP`), or null. */
export function sweepPoint(
  state: MatchState,
  p: PlayerState,
  goal: Vec2,
  practice: boolean,
  runaway: boolean,
): Vec2 | null {
  const ball = state.ball
  if (practice || ball.isShot || ball.inHands || ball.z > 1.2) return null
  if (ball.lastTouchTeam === p.team || ball.lastTouchTeam === null) return null
  if (!runaway && ball.mode !== 'free') return null
  const speed = len(ball.vel)
  if (speed < 1) return null
  // (Rolling his way: towards his goal line.)
  const toGoal = normalize(sub(goal, ball.pos))
  if ((ball.vel.x * toGoal.x + ball.vel.y * toGoal.y) / speed < KEEPER_SWEEP.towards) return null
  const meet = interceptPoint(state, p)
  const d = dist(meet, goal)
  if (d < COURT.penaltyAreaRadius + 0.5 || d > KEEPER_SWEEP.range) return null
  const myT = estimateTimeToReach(p, meet)
  for (const o of state.players) {
    if (o.offCourt || o.id === p.id) continue
    const t = estimateTimeToReach(o, meet)
    if (o.team !== p.team && t < myT + KEEPER_SWEEP.margin) return null
    if (o.team === p.team && t < myT) return null
  }
  return meet
}

/** `sweepPoint` for the keeper `p` in a match (the player is given him then, `keeperControlAllowed`). */
export function keeperSweeping(state: MatchState, p: PlayerState): Vec2 | null {
  const goal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  const ball = state.ball
  const carrier = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  const runaway =
    carrier !== null &&
    carrier.team !== p.team &&
    !ball.inHands &&
    dist(carrier.pos, ball.pos) > TOUCH.reach[1] + KEEPER_CLAIM.beyondReach
  return sweepPoint(state, p, goal, state.drill, runaway)
}

/** An opponent carrier through on goal on his own (`KEEPER_ONE_V_ONE`). */
function oneOnOne(state: MatchState, gk: PlayerState, carrier: PlayerState, goal: Vec2, db: number): boolean {
  if (carrier.team === gk.team || carrier.role === 'GK' || db > KEEPER_ONE_V_ONE.from || db < 2) return false
  if (Math.abs(carrier.pos.x) > 8 || !isBreakaway(state, carrier, goal)) return false
  // A second attacker up with him: a square ball would beat a keeper who has come out.
  for (const o of state.players)
    if (o.team === carrier.team && o.id !== carrier.id && o.role !== 'GK' && dist(o.pos, goal) < db + 2)
      return false
  return true
}

/**
 * Where the keeper meets a ball of his own side running over his goal line near the goal
 * (`KEEPER_KEEP_IN`), or null: not going over there, or he cannot get there (or an opponent is first).
 */
function keepInPoint(state: MatchState, gk: PlayerState, goalLineY: number): Vec2 | null {
  const ball = state.ball
  const toLine = Math.sign(goalLineY)
  if (ball.vel.y * toLine < 1 || ball.z > PLAYER.goalkeeperReachHeight) return null
  let pos = ball.pos
  let vel = ball.vel
  const h = 0.04
  for (let t = 0; t < 3; t += h) {
    const s = len(vel)
    if (s < 0.3) return null // it stops in play
    const ns = Math.max(0, s - (BALL.rollingDecel + BALL.rollingDrag * s) * h)
    vel = { x: (vel.x / s) * ns, y: (vel.y / s) * ns }
    pos = addScaled(pos, vel, h)
    if ((pos.y - goalLineY) * toLine >= 0) {
      if (Math.abs(pos.x) > COURT.goalHalfWidth + KEEPER_KEEP_IN.wide) return null
      break
    }
  }
  if ((pos.y - goalLineY) * toLine < 0) return null
  // The first point on its path he gets to in time (a little in from the line).
  pos = ball.pos
  vel = ball.vel
  for (let t = 0; t < 3; t += h) {
    const s = len(vel)
    const ns = Math.max(0, s - (BALL.rollingDecel + BALL.rollingDrag * s) * h)
    vel = { x: (vel.x / s) * ns, y: (vel.y / s) * ns }
    pos = addScaled(pos, vel, h)
    if ((pos.y - goalLineY) * toLine > -0.15) return null // too late
    const myT = estimateTimeToReach(gk, pos)
    if (myT > t + KEEPER_KEEP_IN.slack) continue
    for (const o of state.players)
      if (o.team !== gk.team && !o.offCourt && estimateTimeToReach(o, pos) < myT - 0.1) return null
    return pos
  }
  return null
}

/**
 * Predict whether a free ball will cross the goal line inside (or just outside) the goal mouth.
 * Returns the point on the ball's path where the keeper should be: at the keeper's current depth
 * (0.4..1.6 m off the line) so he steps across the line of the shot instead of retreating.
 */
function predictGoalThreat(ball: MatchState['ball'], goalLineY: number, gk: PlayerState): Vec2 | null {
  const dirToGoal = Math.sign(goalLineY)
  if (ball.vel.y * dirToGoal < 3) return null
  const depth = clamp(Math.abs(goalLineY - gk.pos.y), 0.4, 1.6)
  const planeY = goalLineY - dirToGoal * depth
  // Sample the rolling/flying ball forward (simple deceleration model, 3 s horizon).
  let x = ball.pos.x
  let y = ball.pos.y
  let vx = ball.vel.x
  let vy = ball.vel.y
  const h = 0.02
  let atPlane: Vec2 | null = null
  for (let t = 0; t < 3; t += h) {
    const sp = Math.hypot(vx, vy)
    if (sp < 0.5) return null
    const ns = Math.max(0, sp - 1.9 * h)
    vx = (vx / sp) * ns
    vy = (vy / sp) * ns
    x += vx * h
    y += vy * h
    if (!atPlane && (y - planeY) * dirToGoal >= 0) atPlane = { x, y: planeY }
    if ((y - goalLineY) * dirToGoal >= 0) {
      if (Math.abs(x) > COURT.goalHalfWidth + 0.6) return null
      const target = atPlane ?? { x, y: planeY }
      return { x: clamp(target.x, -1.7, 1.7), y: target.y }
    }
  }
  return null
}

/** Apex height (m) of the keeper's arced throw over `d` metres. */
function lobApex(d: number): number {
  // (Was 2.4-4.2 m: a slow, floating ball; a keeper's overarm throw is quicker and flatter. The user,
  // 2026-12-09.)
  return clamp(1.8 + d * 0.07, 2.2, 3.2)
}

/**
 * An arced throw to `t` is contested when an opponent can get to where it comes down by the time it
 * gets there: the ball is in the air for a second or more, so a receiver already on the spot has to
 * wait for it — an opponent arriving as it drops (the human player sprints in) takes it off him.
 */
function lobContested(state: MatchState, keeper: PlayerState, t: PlayerState): boolean {
  // Where it comes down: short of where the receiver will be (as lobThrow aims it).
  const aim = addScaled(t.pos, t.vel, 0.5)
  const landing = {
    x: keeper.pos.x + (aim.x - keeper.pos.x) * 0.85,
    y: keeper.pos.y + (aim.y - keeper.pos.y) * 0.85,
  }
  const apex = lobApex(dist(aim, keeper.pos))
  const g = BALL.gravity
  const flight = Math.sqrt((2 * Math.max(0.1, apex - THROW.releaseHeight)) / g) + Math.sqrt((2 * apex) / g)
  // The ball is his once it has come down and he has it under control.
  const mine = Math.max(estimateTimeToReach(t, landing), flight) + 0.25
  for (const o of state.players) {
    if (o.team === keeper.team || o.role === 'GK') continue
    const human = o.id === state.controlledId
    const theirs = estimateTimeToReach(o, landing) * (human ? 0.85 : 1)
    if (theirs < mine + (human ? 0.2 : -0.1)) return true
  }
  return false
}
