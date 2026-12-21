/** Team defending: ball winner, cover defender, diamond marking, 2 v 1, transitions. */
import { clamp } from '../../core/math/scalar'
import { addScaled, closestOnSegment, dist, len, normalize, sub, type Vec2 } from '../../core/math/vec2'
import { estimateTimeToReach } from '../../physics/PlayerPhysics'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import { COURT, HUMAN_DEFENCE } from '../../simulation/SimulationConfig'
import { diamondAnchor } from '../positioning/Formation'
import { RECOVER_TIME } from '../common'
import { blockTopOf } from '../../simulation/Tactics'
import { meetBall } from '../passing'
import { pressTriggerActive } from './pressing'
import { defensiveRole } from './roles'
import { MARKING_GAP, markingLooseness } from './markingQuality'

/**
 * Anti-ball-chasing: at most one player per team goes for the ball (loose ball or pressing the
 * carrier). On the human team the AI only takes this role when the human player is clearly slower.
 */
/** The human steering away from a loose ball over `near` m off counts as `late` s later to it. */
const LOOSE_LEAVE = { near: 0.9, late: 1 }

export function pickBallWinner(state: MatchState, team: TeamId): number | null {
  const ball = state.ball
  if (state.phase !== 'play') return null
  const owner = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  if (owner && owner.team === team) return null
  // Nobody presses a keeper holding the ball in their hands; the team drops into shape instead.
  if (owner && ball.inHands) return null
  if (ball.mode === 'free' && ball.intendedReceiverId !== null) {
    const recv = state.players[ball.intendedReceiverId]!
    if (recv.team === team) return recv.id
  }
  const target = owner ? owner.pos : addScaled(ball.pos, ball.vel, 0.35)
  // A loose ball (not a pass on its way to somebody: cutting those out has its own rules): who really
  // gets to it first along its path.
  const loose = owner === null && ball.mode === 'free' && ball.z < 1 && ball.intendedReceiverId === null
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  // Counter-attack against us: a defender goal-side of the carrier engages him (delays him while the
  // others recover) rather than one chasing from behind.
  const preferGoalSide = owner !== null && state.defTransition[team]
  // 2 v 1: the last defender does not rush the carrier (he covers the pass, see twoVersusOne); a
  // teammate chasing from behind may press.
  const outnumbered = twoVersusOne(state, team)
  let best: PlayerState | null = null
  let bestT = Infinity
  let humanT = Infinity
  for (const p of state.players) {
    // (Not a player walking off to be substituted.)
    if (p.team !== team || p.role === 'GK' || p.offCourt) continue
    const meet = loose ? meetBall(state, p).time : Infinity
    let t = meet < Infinity ? meet : estimateTimeToReach(p, target)
    // The current presser keeps the job unless someone is clearly faster (no flicker between two).
    // Near our goal a presser who is on the carrier stays on him: a handover there leaves the
    // shooter free while the two defenders swap men (the man near him is for the others).
    const pressing = p.aiState === 'press' || p.aiState === 'chase'
    const engaged =
      pressing && owner !== null && dist(target, ownGoal) < NEAR_GOAL_MARKING && dist(p.pos, owner.pos) < 2.5
    if (pressing) t -= engaged ? 1.2 : 0.3
    if (preferGoalSide && dist(p.pos, ownGoal) > dist(target, ownGoal) - 0.5) t += 1.0
    // Near our goal the fixo does not leave a man he is marking in front of goal to press the ball
    // (unless he is the last man: then he must).
    if (outnumbered && p.id === outnumbered.defender.id) continue
    const drole = defensiveRole(state, p)
    // The man already on the back of a carrier with his back to our goal (their pivot receiving) stays
    // on him: he follows him in, while another drops off would leave the pivot free to turn (the user,
    // 2026-12-12). On his back he contains, he does not dive in (movement.ts `BACK_CONTAIN`).
    const onHisBack = owner !== null && onPivotsBack(state, p, owner)
    if (onHisBack) t -= ON_HIS_BACK.bonus
    // The last man does not go up to press the ball outside his area (an ala or the pivot does).
    else if (drole === 'FIXO' && owner && dist(target, ownGoal) > 15 && steadyDefence(state, team)) t += 0.9
    if (drole === 'FIXO' && owner && !engaged && dist(target, ownGoal) < 16 && fixoHasMan(state, p, owner.id))
      t += 0.8
    // The pivot holds the middle and his man; the alas press the carrier. Only a carrier with his
    // back to our goal (facing his own) is the pivot's to press: he closes the pass back.
    // The pivot presses a carrier in the middle (he is the one there); out on a wing the ala on that
    // side does — unless the carrier has his back to our goal.
    if (drole === 'PIVOT' && owner)
      t += carrierBackToGoal(state, owner) ? -0.3 : Math.abs(owner.pos.x) < 3.5 ? -0.2 : 1.4
    if (p.id === state.controlledId) {
      // (The human steering away from a loose ball does not have it: a teammate goes, the user's video
      // 2026-12-21, where it lay between two of ours.)
      const to = sub(ball.pos, p.pos)
      const going = p.moveIntent.x * to.x + p.moveIntent.y * to.y > 0.3 * len(p.moveIntent) * len(to)
      const idle = len(p.moveIntent) < 0.1
      humanT = loose && !going && !idle && len(to) > LOOSE_LEAVE.near ? t + LOOSE_LEAVE.late : t
      continue
    }
    if (t < bestT) {
      bestT = t
      best = p
    }
  }
  if (!best) return null
  if (state.humanTeam === team && state.controlledId !== null && !(bestT < humanT - (loose ? 0.3 : 0.7)))
    return null
  return best.id
}

/**
 * The defender on a back-to-goal carrier's back (within `reach` m, goal-side) keeps him (`bonus` s);
 * on a pass to the man he is behind, he follows him in `follow` m goal-side of him.
 */
// (reach 0: switched off 2026-12-13, the user: the defending was more realistic before 2026-12-12.)
export const ON_HIS_BACK = { reach: 0, bonus: 1, follow: 0.8 } as const

/**
 * `p` is on the back of `a`: a human team's pivot (or the human) with his back to our goal within
 * `PIVOT_MARK.followFrom` m of it, `p` goal-side of him within `ON_HIS_BACK.reach` m.
 */
export function onPivotsBack(state: MatchState, p: PlayerState, a: PlayerState): boolean {
  if (a.team === p.team || state.drill || !carrierBackToGoal(state, a)) return false
  const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  if (dist(a.pos, ownGoal) > PIVOT_MARK.followFrom || dist(p.pos, a.pos) > ON_HIS_BACK.reach) return false
  if (dist(p.pos, ownGoal) >= dist(a.pos, ownGoal)) return false
  // (Against a human team only: the computer v computer balance stays as it was.)
  return a.team === state.humanTeam && (a.id === state.controlledId || a.role === 'PIVOT')
}

/** The carrier faces his own goal (back to the goal he attacks): he can only play it back. */
export function carrierBackToGoal(state: MatchState, owner: PlayerState): boolean {
  return Math.sin(owner.facing) * state.teams[owner.team].attackDir < -0.45
}

/**
 * Defending: every defender outside the press has one opponent to mark, chosen so that each
 * opponent is picked up by the defender whose diamond position is nearest (one-to-one). He stands
 * goal-side of his man, a little towards the ball, without leaving his zone of the diamond.
 */
/**
 * The ala away from the ball (the user, 2026-12-21: he stood out wide by his man, the way to their pivot
 * open through the middle): with the ball to a side and his man over on the other, he tucks in on the line
 * from the ball to their pivot, or to the middle, goal-side of his man. Off his man only as far as he makes
 * up while a ball across is on its way: in by `perMetre` of its length past `from` m, at most `far` m (`nearGoal`
 * m with the man within `goalRange` m of our goal).
 */
export const WEAK_SIDE = {
  ballWide: 2.5,
  from: 3,
  perMetre: 0.6,
  far: 6,
  nearGoal: 2.2,
  goalRange: 10,
  /** Goal-side of his man and the ball by this much, and at most this much deeper (m). */
  goalSide: 0.6,
  deeper: 3.5,
  over: 1.5,
} as const

function weakSideSpot(
  state: MatchState,
  p: PlayerState,
  man: PlayerState,
  role: PlayerState['role'],
): Vec2 | null {
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (state.drill || state.phase !== 'play' || !owner || owner.team === p.team || owner.role === 'GK')
    return null
  if (role !== 'ALA_L' && role !== 'ALA_R') return null
  const W = WEAK_SIDE
  const side = Math.sign(man.pos.x)
  if (Math.abs(owner.pos.x) < W.ballWide || side === Math.sign(owner.pos.x) || Math.abs(man.pos.x) < 2)
    return null
  const dir = state.teams[p.team].attackDir
  const ownGoal = { x: 0, y: -dir * COURT.halfLength }
  const pivot = opponentPivot(state, p.team, owner)
  if (pivot?.id === man.id) return null
  const off = Math.min(
    dist(man.pos, ownGoal) < W.goalRange ? W.nearGoal : W.far,
    Math.max(1.2, (dist(man.pos, owner.pos) - W.from) * W.perMetre),
  )
  // Goal-side of his man and of the ball, in the middle; on the line to the pivot when that is there. In
  // first, only a little deeper: a limit on the straight distance left him wide.
  const deep = Math.min(man.pos.y * dir, owner.pos.y * dir) - W.goalSide
  let x = 0.8
  let depth = deep - 1
  if (pivot) {
    // The line crosses at that depth here: on it, at most `over` m past the middle.
    const down = owner.pos.y * dir - pivot.pos.y * dir
    depth = Math.max(deep - W.deeper, pivot.pos.y * dir + 2)
    const t = clamp((owner.pos.y * dir - depth) / Math.max(down, 0.1), 0, 1)
    x = clamp((owner.pos.x + (pivot.pos.x - owner.pos.x) * t) * side, -W.over, 3)
    depth = Math.min(depth, deep)
  }
  const spot = { x: side * Math.max(x, Math.abs(man.pos.x) - off), y: dir * depth }
  return { x: spot.x, y: dir * Math.max(spot.y * dir, -COURT.halfLength + 2) }
}

export function markingPosition(state: MatchState, p: PlayerState, pressing: (number | null)[]): Vec2 {
  const dir = state.teams[p.team].attackDir
  const ball = state.ball.pos
  // The carrier drives at our goal and this man is in his way: he holds the line (no swapping men).
  if (laneKeeper(state, p.team, pressing) === p.id) {
    const owner = state.players[state.ball.ownerId!]!
    const toGoal = normalize(sub({ x: 0, y: -dir * COURT.halfLength }, owner.pos))
    return addScaled(owner.pos, toGoal, clamp(dist(p.pos, owner.pos), LANE_KEEP.near, LANE_KEEP.far))
  }
  const role = defensiveRole(state, p)
  const anchor = diamondAnchor(role, dir, ball, state.teams[p.team].tactics)
  const man = markingAssignment(state, p.team, pressing).get(p.id)
  p.aiMarkId = man ?? null
  if (man === undefined) return anchor
  const a = state.players[man]!
  const ownGoal = { x: 0, y: -dir * COURT.halfLength }
  // The last man with a harmless man (out at the far touch line, the ball on the other side near our
  // goal) covers the middle instead of following him out (the user, 2026-12-12: he went out to such a
  // man and left a 2 v 1 on the ball side; a ball across to him is long and can be read).
  if (lastManCovers(state, p, a)) {
    const s = Math.sign(a.pos.x)
    const toBall = normalize(sub(ball, ownGoal))
    const cover = addScaled(ownGoal, toBall, LAST_MAN_COVER.depth)
    return { x: s * Math.min(cover.x * s, LAST_MAN_COVER.maxX), y: cover.y }
  }
  // The ball out wide near our goal and his man at (or going to) the back post: stay between the ball
  // and him, so the ball across to the far post is cut out (goal-side would be in the net).
  const backPost = backPostThreat(state, p.team, a)
  if (backPost) return backPost
  // A run in behind: his man is going for our goal (or has got goal-side of him) — he goes with him,
  // goal-side and tight, whatever his zone (no lane screening, no staying in the middle).
  if (isRunningAtGoal(state, p, a)) {
    const toGoal = normalize(sub(ownGoal, a.pos))
    const lead = { x: a.vel.x * 0.35, y: a.vel.y * 0.35 }
    return { x: a.pos.x + toGoal.x * 0.9 + lead.x, y: a.pos.y + toGoal.y * 0.9 + lead.y }
  }
  // A pressing trigger: everybody marks tight for the jump (as in a high press).
  // (The zone a defender follows his man in stays the team's own: a low block does not leave it.)
  const tacticHeight = state.teams[p.team].tactics.pressing
  const height = pressTriggerActive(state, p.team) ? 'high' : tacticHeight
  // Their pivot (their furthest man up) is marked tight wherever the ball is: the pass into him is the
  // one to stop (diamond; the box marks as usual).
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  const isPivot =
    state.teams[p.team].tactics.formation !== '2-2' &&
    owner !== null &&
    owner.team !== p.team &&
    opponentPivot(state, p.team, owner)?.id === a.id
  const weak = weakSideSpot(state, p, a, role)
  if (weak) return weak
  // Tighter the closer he is to goal and to the ball; looser far away (still goal-side). A high press
  // marks tight everywhere.
  const humanMan = a.team === state.humanTeam && !state.drill
  const tight =
    (isPivot
      ? 1.1
      : height === 'high'
        ? clamp(0.8 + (dist(a.pos, ball) - 6) / 30, 0.8, 1.4)
        : clamp(1 + (dist(a.pos, ownGoal) - 8) / 14 + (dist(a.pos, ball) - 6) / 20, 1, 2.2)) *
    (humanMan
      ? HUMAN_DEFENCE.markTight *
        clamp(
          HUMAN_DEFENCE.nearTight +
            ((1 - HUMAN_DEFENCE.nearTight) * (dist(a.pos, ownGoal) - HUMAN_DEFENCE.nearAt)) /
              (HUMAN_DEFENCE.nearFrom - HUMAN_DEFENCE.nearAt),
          HUMAN_DEFENCE.nearTight,
          1,
        )
      : 1)
  // A clearly weaker team marks from further off and sags more (see markingQuality.ts).
  const loose = markingLooseness(state, p.team)
  const goalSide = addScaled(a.pos, normalize(sub(ownGoal, a.pos)), tight + loose * MARKING_GAP.extraGap)
  // Inside shoulder: cover the middle side of the man (and a touch towards the ball).
  const inside = {
    x: -Math.sign(a.pos.x) * Math.min(humanMan ? HUMAN_DEFENCE.markInside : 0.8, Math.abs(a.pos.x) * 0.3),
    y: 0,
  }
  let mark = addScaled({ x: goalSide.x + inside.x, y: goalSide.y }, normalize(sub(ball, goalSide)), 0.15)
  // Help side: a man far from the ball is marked loosely, sagging towards the middle in front of goal
  // so the defender can cover a carrier who gets through.
  const away =
    (isPivot ? 0 : clamp((dist(a.pos, ball) - 7) / 10, 0, height === 'high' ? 0.2 : 0.45)) +
    loose * MARKING_GAP.extraSag
  const middle = { x: a.pos.x * 0.3, y: (a.pos.y + ownGoal.y) / 2 }
  mark = { x: mark.x + (middle.x - mark.x) * away, y: mark.y + (middle.y - mark.y) * away }
  mark = denyPivotLane(state, p, a, mark)
  // Their pivot within reach of our goal (or a pass on its way to him there): his marker goes up with
  // him and does not sit back on the area line. He stays on the line from the pivot to our goal — on
  // his back, blocking the turn on the goal side — and never fronts him or steps past him to the ball.
  // Most spells of possession he is tight on his back (PIVOT_MARK.tight); in the others a step late,
  // never more than PIVOT_MARK.late. Deterministic: from the possession's start tick and the defender.
  const passToHim =
    state.ball.ownerId === null &&
    state.ball.intendedReceiverId === a.id &&
    state.ball.lastTouchTeam !== p.team
  // In front of our goal (inside `PIVOT_MARK.closeIn`) he is always tight on his back: the turn
  // there is a shot.
  const pivotToGoal = dist(a.pos, ownGoal)
  if ((isPivot || passToHim) && pivotToGoal < PIVOT_MARK.followFrom) {
    const lag = ((((state.possessionSinceTick * 7 + p.id * 13) % 10) + 10) % 10) / 9
    const late =
      pivotToGoal < PIVOT_MARK.closeIn || lag < PIVOT_MARK.tightShare
        ? 0
        : (lag - PIVOT_MARK.tightShare) / (1 - PIVOT_MARK.tightShare)
    const gap = PIVOT_MARK.tight + (PIVOT_MARK.late - PIVOT_MARK.tight) * late
    return addScaled(a.pos, normalize(sub(ownGoal, a.pos)), gap)
  }
  // A man in front of our goal is followed even outside the zone.
  if (dist(a.pos, ownGoal) < 9) return mark
  const off = sub(mark, anchor)
  // The fixo guards the middle and leaves his zone least. A man between the ball and our goal is
  // dangerous: he is followed further out of the zone.
  const ahead = dist(a.pos, ownGoal) < dist(ball, ownGoal)
  const steady = steadyDefence(state, p.team)
  // A low block does not follow men up the court out of the block; a high press follows them further.
  const zone =
    // (Unless it is a high press or a jump the last man keeps near his place and hands men over.)
    (role === 'FIXO' ? (steady ? 2.8 : 4) : role === 'PIVOT' ? 6.5 : 5.5) +
    // (The fixo slides across to a man goal-side of the ball on the ball side, covering the ala.)
    (ahead ? (role === 'FIXO' ? 4.5 : 3) : 0) +
    (tacticHeight === 'low' ? -2 : tacticHeight === 'high' ? 3 : 0)
  const l = len(off)
  let pos = l > zone ? addScaled(anchor, off, zone / l) : mark
  // The last man is not drawn up the court after his man: at most a step above his place, though any
  // man within about 10 m of our goal is his to go to.
  if (role === 'FIXO' && steady) {
    const top = Math.max(anchor.y * dir + 1, -COURT.halfLength + 10.5)
    if (pos.y * dir > top) pos = { x: pos.x, y: dir * top }
  }
  // The pivot keeps the middle closed: he does not follow the ball or his man out to the wings (the
  // ala on that side takes a man there).
  // (Two of theirs on one wing: one more of ours is there too.)
  const wide = overloadedWing(state, p.team) === Math.sign(a.pos.x) ? 6.5 : 3.5
  if (role === 'PIVOT') return { x: clamp(pos.x, -wide, wide), y: pos.y }
  // An ala keeps his side of the diamond: at most a couple of metres over the middle.
  if (role === 'ALA_L' || role === 'ALA_R') {
    const ownSide = role === 'ALA_L' ? dir : -dir
    if (-ownSide * pos.x > 2) return { x: -ownSide * 2, y: pos.y }
  }
  return pos
}

/**
 * The last man (deepest outfield defender) and a man of his out wide on the far side (`wide` m or more
 * from the middle, `apart` m or more across from the ball, the ball within `ballFrom` m of our goal, the
 * man not within `near` m of our goal nor running at it at `run` m/s, and we outnumbered within
 * `ballFrom` m of our goal): he covers the middle, `depth` m
 * out on the line from our goal to the ball, at most `maxX` m over to that side.
 */
// (Against the human team switched off 2026-12-13, the user: the defending was more realistic before
// 2026-12-12; `lastManCovers`.)
export const LAST_MAN_COVER = {
  wide: 5.5,
  apart: 8,
  ballFrom: 16,
  maxX: 2.5,
  near: 6,
  run: 2,
  depth: 5,
} as const

function lastManCovers(state: MatchState, p: PlayerState, a: PlayerState): boolean {
  const dir = state.teams[p.team].attackDir
  const ownGoal = { x: 0, y: -dir * COURT.halfLength }
  const ball = state.ball.pos
  if (dist(ball, ownGoal) > LAST_MAN_COVER.ballFrom || a.team === state.humanTeam) return false
  if (Math.abs(a.pos.x) < LAST_MAN_COVER.wide || Math.abs(a.pos.x - ball.x) < LAST_MAN_COVER.apart)
    return false
  if (Math.sign(a.pos.x) === Math.sign(ball.x) || dist(a.pos, ownGoal) < LAST_MAN_COVER.near) return false
  const toGoal = normalize(sub(ownGoal, a.pos))
  if (a.vel.x * toGoal.x + a.vel.y * toGoal.y > LAST_MAN_COVER.run) return false
  for (const q of state.players)
    if (q.team === p.team && q.role !== 'GK' && !q.offCourt && q.id !== p.id && q.pos.y * dir < p.pos.y * dir)
      return false
  // Only when we are short near our goal (their outfield men within `ballFrom` m outnumber ours).
  let theirs = 0
  let ours = 0
  for (const q of state.players) {
    if (q.role === 'GK' || q.offCourt || dist(q.pos, ownGoal) > LAST_MAN_COVER.ballFrom) continue
    if (q.team === p.team) ours++
    else theirs++
  }
  if (theirs <= ours) return false
  return true
}

/** Back-post tracking (see `backPostThreat`): metres from the man towards the ball, and goal-side. */
const BACK_POST = { side: 3, depth: 14, near: 5, reach: 11, runSpeed: 2, ballSide: 0.9, goalSide: 0.3 }

/**
 * The ball is with an opponent out wide near our goal (more than 3 m from the middle, within 14 m) and
 * `man`, on the far side of the goal, is at the far post (within 5 m of it) or running there (within 11 m, at 2 m/s or faster): the
 * spot that cuts out the ball across to him — on the line from the ball to him, just ball-side and a
 * touch goal-side. Otherwise null.
 */
export function backPostThreat(state: MatchState, team: TeamId, man: PlayerState): Vec2 | null {
  const b = state.ball
  const owner = b.ownerId !== null ? state.players[b.ownerId]! : null
  if (!owner || owner.team === team || owner.id === man.id || state.phase !== 'play') return null
  // (The Lab drill lets the move be practised: its defenders do not read it.)
  if (state.drill) return null
  const dir = state.teams[team].attackDir
  const goalY = -dir * COURT.halfLength
  if (Math.abs(b.pos.x) < BACK_POST.side || Math.hypot(b.pos.x, b.pos.y - goalY) > BACK_POST.depth)
    return null
  const side = Math.sign(b.pos.x)
  const farPost = { x: -side * 1.9, y: goalY + dir * 1.3 }
  const d = dist(man.pos, farPost)
  const to = normalize(sub(farPost, man.pos))
  const running = d < BACK_POST.reach && man.vel.x * to.x + man.vel.y * to.y > BACK_POST.runSpeed
  if (d > BACK_POST.near && !running) return null
  // (Only a man on the far side: one in front of goal or on the ball's side is marked as usual.)
  if (man.pos.x * side > -1) return null
  const toBall = normalize(sub(b.pos, man.pos))
  return {
    x: man.pos.x + toBall.x * BACK_POST.ballSide,
    y: man.pos.y + toBall.y * BACK_POST.ballSide + dir * -BACK_POST.goalSide,
  }
}

/**
 * Diamond defence: shut the pass into their pivot (their most advanced player) while marking. The
 * pivot's own marker fronts him a little on the ball side; the others, unless their man is the
 * carrier's immediate option, lean off their man into the line from the ball to the pivot — the
 * defensive pivot (top of the diamond) most. They stay within reach of their man, so when the ball
 * is moved across the line has to be shut again, and in that moment the pass into the pivot (in the
 * middle or out on the wing) can open.
 */
/**
 * The man `p` marks is making a run at our goal: moving towards it fast, or already goal-side of his
 * marker (beaten), in our half of the court.
 */
export function isRunningAtGoal(state: MatchState, p: PlayerState, man: PlayerState): boolean {
  if (state.ball.ownerId === man.id) return false
  const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  const toGoal = normalize(sub(ownGoal, man.pos))
  const speedAtGoal = man.vel.x * toGoal.x + man.vel.y * toGoal.y
  const dMan = dist(man.pos, ownGoal)
  if (dMan > 20) return false
  // A real run (fast at goal), or past his marker and still going for goal.
  return speedAtGoal > 3 || (speedAtGoal > 1.2 && dMan < dist(p.pos, ownGoal) - 0.8)
}

/**
 * Not a high press: the last man holds his place in the diamond and men are taken over in each one's own
 * area (also while the others jump on a pressing cue). Now and then (one five-second spell in five) he
 * follows his man further up all the same.
 */
export function steadyDefence(state: MatchState, team: TeamId): boolean {
  if (state.teams[team].tactics.pressing === 'high') return false
  return Math.floor(state.tick / 300 + team * 2) % 5 !== 0
}

/** The wing (sign of x) where at least two of their outfield players are, in our half; 0: none. */
export function overloadedWing(state: MatchState, team: TeamId): number {
  const dir = state.teams[team].attackDir
  for (const side of [-1, 1]) {
    let n = 0
    for (const o of state.players)
      if (o.team !== team && o.role !== 'GK' && o.pos.x * side > 4.5 && o.pos.y * dir < 2) n++
    if (n >= 2) return side
  }
  return 0
}

/** Their pivot: the opponent (not the carrier) nearest our goal, clearly ahead of the ball; or null. */
export function opponentPivot(state: MatchState, team: TeamId, owner: PlayerState): PlayerState | null {
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  let pivot: PlayerState | null = null
  for (const o of state.players) {
    if (o.team === team || o.role === 'GK' || o.id === owner.id) continue
    if (!pivot || dist(o.pos, ownGoal) < dist(pivot.pos, ownGoal)) pivot = o
  }
  if (!pivot || dist(owner.pos, ownGoal) - dist(pivot.pos, ownGoal) < 4) return null
  return pivot
}

function denyPivotLane(state: MatchState, p: PlayerState, man: PlayerState, mark: Vec2): Vec2 {
  if (state.teams[p.team].tactics.formation === '2-2') return mark
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team === p.team || owner.role === 'GK') return mark
  const pivot = opponentPivot(state, p.team, owner)
  if (!pivot) return mark
  if (man.id === pivot.id) {
    // Front him a little on the ball side (still goal-side of him).
    return addScaled(mark, normalize(sub(owner.pos, man.pos)), 0.45)
  }
  // His own man close to the ball is the carrier's first option: mark him, do not leave him.
  if (dist(man.pos, owner.pos) < 3) return mark
  const { point, t } = closestOnSegment(owner.pos, pivot.pos, mark)
  if (t < 0.15 || t > 0.85) return mark
  const gap = dist(point, mark)
  if (gap < 0.05 || gap > 7) return mark
  // Our pivot (top of the diamond) is the screen in front of their pivot: in their build-up (ball well
  // away from our goal) he stands in the line itself, his own man may be up to 5 m away.
  if (
    defensiveRole(state, p) === 'PIVOT' &&
    dist(owner.pos, { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }) > 13
  ) {
    let screen = { x: mark.x + (point.x - mark.x) * 0.8, y: mark.y + (point.y - mark.y) * 0.8 }
    if (dist(screen, man.pos) > 5) screen = addScaled(man.pos, normalize(sub(screen, man.pos)), 5)
    // Not above the top of the team's block (the pressing height decides how high that is).
    const dir = state.teams[p.team].attackDir
    const topY =
      -dir * COURT.halfLength + dir * blockTopOf(state.teams[p.team].tactics) * 2 * COURT.halfLength
    if ((screen.y - topY) * dir > 0) screen = { x: screen.x, y: topY }
    return screen
  }
  const weight = defensiveRole(state, p) === 'PIVOT' ? 1 : 0.75
  // A man of his ahead of the ball (between it and our goal) and close to it is a threat himself:
  // only a small lean off him then.
  const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  const threat = dist(man.pos, ownGoal) < dist(owner.pos, ownGoal) && dist(man.pos, owner.pos) < 8.5
  let out = addScaled(mark, normalize(sub(point, mark)), Math.min(threat ? 0.8 : 1.8, gap * 0.6) * weight)
  // Never so far off that his man is free: within 3.5 m of him.
  const fromMan = dist(out, man.pos)
  if (fromMan > 3.5) out = addScaled(man.pos, normalize(sub(out, man.pos)), 3.5)
  return out
}

/**
 * 2 v 1 tuning (distances of the carrier from our goal, metres). Far out the last defender covers the
 * passing lane to the second attacker instead of rushing the carrier; from `closeFrom` in he moves
 * closer to the carrier the nearer they get, standing goal-side of him by `coverDistance` (3-4 m outside
 * the penalty-area arc); from `markDistance` (the arc or a couple of metres before it) he marks the
 * second attacker and the keeper comes out to the arc to block the shot.
 */
export const TWO_V_ONE = {
  /** From here in, the cover moves gradually from the passing lane towards the carrier. */
  closeFrom: 16,
  coverDistance: 9.8,
  markDistance: 8,
  maxDistance: 20,
  /** A second defender this close (m) to the carrier makes it a 2 v 2, not a 2 v 1. */
  helperDistance: 3,
} as const

export interface TwoVersusOne {
  defender: PlayerState
  carrier: PlayerState
  mate: PlayerState
  carrierToGoal: number
}

/**
 * Outnumbered near our goal: an opponent carries the ball within 20 m, exactly one of our outfield
 * players is goal-side of him and a second attacker is level or ahead of the ball close by.
 */
export function twoVersusOne(state: MatchState, team: TeamId): TwoVersusOne | null {
  if (state.phase !== 'play') return null
  const ball = state.ball
  const carrier = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  if (!carrier || carrier.team === team || carrier.role === 'GK' || ball.inHands) return null
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  const carrierToGoal = dist(carrier.pos, ownGoal)
  if (carrierToGoal > TWO_V_ONE.maxDistance) return null
  const goalSide = state.players.filter(
    (q) => q.team === team && q.role !== 'GK' && dist(q.pos, ownGoal) < carrierToGoal + 0.4,
  )
  if (goalSide.length !== 1) return null
  // A second defender right on the carrier (just behind him) is still in it: that is a 2 v 2, where
  // the man on the ball stays on him (handing him over there left the shooter free).
  if (
    state.players.some(
      (q) =>
        q.team === team &&
        q.role !== 'GK' &&
        q.id !== goalSide[0]!.id &&
        dist(q.pos, carrier.pos) < TWO_V_ONE.helperDistance,
    )
  )
    return null
  let mate: PlayerState | null = null
  for (const m of state.players) {
    if (m.team !== carrier.team || m.id === carrier.id || m.role === 'GK' || m.offCourt) continue
    if (dist(m.pos, ownGoal) > carrierToGoal + 3 || dist(m.pos, carrier.pos) > 12) continue
    if (!mate || dist(m.pos, ownGoal) < dist(mate.pos, ownGoal)) mate = m
  }
  if (!mate) return null
  return { defender: goalSide[0]!, carrier, mate, carrierToGoal }
}

/** Where the lone defender stands in a 2 v 1 (see TWO_V_ONE). */
export function twoVersusOneSpot(state: MatchState, s: TwoVersusOne): Vec2 {
  const team = s.defender.team
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  // At the arc: mark the second attacker, goal-side and a little towards the ball.
  if (s.carrierToGoal <= TWO_V_ONE.markDistance) {
    const gs = addScaled(s.mate.pos, normalize(sub(ownGoal, s.mate.pos)), 0.8)
    return addScaled(gs, normalize(sub(s.carrier.pos, gs)), 0.4)
  }
  // Further out: in the passing lane to the second attacker (a little goal-side of it), not on the ball.
  const lanePoint = {
    x: s.carrier.pos.x + (s.mate.pos.x - s.carrier.pos.x) * 0.45,
    y: s.carrier.pos.y + (s.mate.pos.y - s.carrier.pos.y) * 0.45,
  }
  const cover = addScaled(lanePoint, normalize(sub(ownGoal, lanePoint)), 0.8)
  // Closing in: the nearer the carrier gets to the arc, the closer to him (goal-side) he stands.
  const onBall = addScaled(s.carrier.pos, normalize(sub(ownGoal, s.carrier.pos)), 1.6)
  const k = clamp(
    (TWO_V_ONE.closeFrom - s.carrierToGoal) / (TWO_V_ONE.closeFrom - TWO_V_ONE.coverDistance),
    0,
    1,
  )
  return { x: cover.x + (onBall.x - cover.x) * k, y: cover.y + (onBall.y - cover.y) * k }
}

/** An opponent (other than the carrier) within 4 m of the fixo, close to our goal. */
function fixoHasMan(state: MatchState, fixo: PlayerState, carrierId: number): boolean {
  const ownGoal = { x: 0, y: -state.teams[fixo.team].attackDir * COURT.halfLength }
  for (const o of state.players)
    if (
      o.team !== fixo.team &&
      o.role !== 'GK' &&
      o.id !== carrierId &&
      dist(o.pos, fixo.pos) < 4 &&
      dist(o.pos, ownGoal) < 12
    )
      return true
  return false
}

/**
 * Marking their pivot near our goal: followed while he is within `followFrom` m of our goal (but not
 * yet inside `closeIn`, where every man is marked tight), standing
 * between `tight` and `late` m goal-side of him (varies per spell of possession), never more than
 * `maxGap` m off.
 */
export const PIVOT_MARK = { followFrom: 18, closeIn: 10, tight: 0.7, late: 2, tightShare: 0.7 } as const

/** Within this distance (m) of our goal a defender keeps the man (or the carrier) he has: no swapping. */
export const NEAR_GOAL_MARKING = 12

/**
 * The carrier dribbling at our goal (the user, 2026-12-07: the fixo sometimes swapped men and left the
 * straight line to goal open): within `within` m of goal, at least `drive` m/s towards it, the defender
 * nearest him who stands in his way (goal-side, within `width` of the line) keeps it, `near`..`far` m in
 * front of him, and is left out of the marking.
 */
export const LANE_KEEP = { within: 16, drive: 1, width: 1.8, near: 1.2, far: 3 } as const

export function laneKeeper(state: MatchState, team: TeamId, pressing: (number | null)[]): number | null {
  const b = state.ball
  if (state.phase !== 'play' || b.ownerId === null || b.inHands) return null
  const owner = state.players[b.ownerId]!
  if (owner.team === team || owner.role === 'GK') return null
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  const d = dist(owner.pos, ownGoal)
  if (d > LANE_KEEP.within) return null
  const toGoal = normalize(sub(ownGoal, owner.pos))
  if (owner.vel.x * toGoal.x + owner.vel.y * toGoal.y < LANE_KEEP.drive) return null
  let best: PlayerState | null = null
  for (const q of state.players) {
    if (q.team !== team || q.role === 'GK' || q.offCourt || q.id === state.controlledId) continue
    if (pressing.includes(q.id) || dist(q.pos, ownGoal) > d - 0.3) continue
    if (dist(closestOnSegment(owner.pos, ownGoal, q.pos).point, q.pos) > LANE_KEEP.width) continue
    if (!best || dist(q.pos, owner.pos) < dist(best.pos, owner.pos)) best = q
  }
  return best?.id ?? null
}

/** One-to-one marking assignment for a defending team: defender id -> opponent id. */
export function markingAssignment(
  state: MatchState,
  team: TeamId,
  pressing: (number | null)[],
): Map<number, number> {
  const dir = state.teams[team].attackDir
  const ball = state.ball.pos
  const keeper = laneKeeper(state, team, pressing)
  const defenders = state.players.filter(
    (d) =>
      d.team === team &&
      d.role !== 'GK' &&
      d.id !== state.controlledId &&
      d.id !== keeper &&
      !pressing.includes(d.id) &&
      !d.offCourt,
  )
  const attackers = state.players.filter(
    (o) => o.team !== team && o.role !== 'GK' && o.id !== state.ball.ownerId && !o.offCourt,
  )
  const droles = defenders.map((d) => defensiveRole(state, d))
  const anchors = defenders.map((_, i) => diamondAnchor(droles[i]!, dir, ball, state.teams[team].tactics))
  // Cost of a pairing: distance from the defender's diamond spot to the man. An ala keeps to his own
  // side (a man on the far side costs extra: he does not run across the court after him), and a
  // pairing that already exists is kept unless another is clearly better (no swapping men to and fro).
  const steady = steadyDefence(state, team)
  const over = overloadedWing(state, team)
  const ownGoal = { x: 0, y: -dir * COURT.halfLength }
  const pairCost = (i: number, j: number): number => {
    const d = defenders[i]!
    const o = attackers[j]!
    let c = dist(anchors[i]!, o.pos)
    const dr = droles[i]!
    if (dr === 'ALA_L' || dr === 'ALA_R') {
      // Team-relative side: ALA_L is on the negative lateral side, i.e. world x = +dir * |x|.
      const ownSide = dr === 'ALA_L' ? dir : -dir
      const across = -ownSide * o.pos.x
      if (across > 1.5) c += 2 + (across - 1.5) * 1.2
    }
    // Our pivot keeps the middle: a man out wide is for an ala or the fixo, not for him.
    if (dr === 'PIVOT' && Math.abs(o.pos.x) > 4.5 && Math.sign(o.pos.x) !== over)
      c += 2.5 + (Math.abs(o.pos.x) - 4.5) * 1.2
    // The last man takes whoever is in his area; a man going up the court is handed over.
    const up = (o.pos.y - anchors[i]!.y) * dir
    if (dr === 'FIXO' && steady && up > 2) c += (up - 2) * 0.9
    if (d.aiMarkId === o.id) c -= steady ? 1 : 1.5
    // Near our goal men are no longer swapped: whoever has a man there stays with him.
    if (d.aiMarkId === o.id && dist(o.pos, ownGoal) < NEAR_GOAL_MARKING) c -= 4
    return c
  }
  // Brute force over assignments (at most 4 x 4 = 24 permutations): minimum total cost.
  let best: number[] = []
  let bestCost = Infinity
  const used = new Array<boolean>(attackers.length).fill(false)
  const pick: number[] = []
  const n = Math.min(defenders.length, attackers.length)
  const rec = (i: number, cost: number) => {
    if (cost >= bestCost) return
    if (i === n) {
      bestCost = cost
      best = [...pick]
      return
    }
    for (let j = 0; j < attackers.length; j++) {
      if (used[j]) continue
      used[j] = true
      pick.push(j)
      rec(i + 1, cost + pairCost(i, j))
      pick.pop()
      used[j] = false
    }
  }
  rec(0, 0)
  const out = new Map<number, number>()
  best.forEach((j, i) => out.set(defenders[i]!.id, attackers[j]!.id))
  return out
}

/**
 * Counter-attack detection. When a team loses the ball with at most one outfield player goal-side of
 * it, it is out of shape: the nearest player (preferably one goal-side) presses, the others sprint
 * back to their men (one-to-one marking) and the cover defender may step out anywhere. It returns to the diamond once the attackers play the ball
 * backwards, the ball goes dead (restart), three players are goal-side again or it wins the ball.
 */
export function updateDefensiveTransitions(state: MatchState): void {
  const ball = state.ball
  for (const team of [0, 1] as const) {
    const defending = state.possessionTeam !== null && state.possessionTeam !== team
    if (!defending || state.phase !== 'play') {
      state.defTransition[team] = false
      continue
    }
    const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
    const ballToGoal = dist(ball.pos, ownGoal)
    let goalSide = 0
    for (const p of state.players)
      if (p.team === team && p.role !== 'GK' && dist(p.pos, ownGoal) < ballToGoal - 1) goalSide++
    // Caught out: the ball was lost with at most one outfield player goal-side of it.
    if (state.aiPrevPossession !== state.possessionTeam) {
      state.defTransition[team] = goalSide < 2
      // Ball lost: everybody switches to defending at once (no waiting for the next decision tick)
      // and sprints back into shape for a moment.
      for (const p of state.players) {
        if (p.team !== team || p.role === 'GK') continue
        p.aiDecisionTimer = 0
        p.aiRecoverTimer = RECOVER_TIME
        p.aiRunTimer = 0
      }
    }
    // Back in shape: three players goal-side of the ball again.
    if (goalSide >= 3) state.defTransition[team] = false
    if (state.defTransition[team] && ball.mode === 'free' && ball.intendedReceiverId !== null) {
      const recv = state.players[ball.intendedReceiverId]!
      const attackDir = state.teams[recv.team].attackDir
      // A pass backwards by the attackers: time to reorganise.
      if (recv.team !== team && ball.vel.y * attackDir < -2) state.defTransition[team] = false
    }
  }
  state.aiPrevPossession = state.possessionTeam
}

/** A beaten defender needs a moment to turn and read the run (s): he aims a little further ahead. */
const RECOVER_READ = 0.25

/** The man on the ball has got past `p`: he is not nearer our goal than the carrier. */
export function beatenBy(state: MatchState, p: PlayerState, owner: PlayerState): boolean {
  const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  return dist(p.pos, ownGoal) > dist(owner.pos, ownGoal) - 0.3
}

/**
 * Where a beaten defender runs: not after the carrier's back but to the first point of his way to our
 * goal where he can be there before him (running without the ball is faster), a step goal-side. Too late
 * for any of it: to the front of the goal.
 */
export function recoverSpot(state: MatchState, p: PlayerState, owner: PlayerState): Vec2 {
  const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  const way = normalize(sub(ownGoal, owner.pos))
  const total = dist(owner.pos, ownGoal)
  const speed = Math.max(2, owner.vel.x * way.x + owner.vel.y * way.y)
  for (let s = 1; s < total - 3; s += 1) {
    const at = addScaled(owner.pos, way, s + 0.8)
    if (estimateTimeToReach(p, at) + RECOVER_READ <= s / speed) return at
  }
  return addScaled(ownGoal, way, -Math.min(4, total * 0.5))
}

/**
 * The first defender (not `p`) has their carrier in hand: near him and goal-side of him, so a second man
 * has nothing to do there (the user's video, 2026-12-21: both went to the same man in a 2 v 2).
 */
export function inHand(state: MatchState, team: TeamId, owner: PlayerState, notId?: number): boolean {
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  const d = dist(owner.pos, ownGoal)
  return state.players.some(
    (m) =>
      m.team === team &&
      m.id !== notId &&
      m.role !== 'GK' &&
      !m.offCourt &&
      dist(m.pos, owner.pos) < IN_HAND.near &&
      dist(m.pos, ownGoal) < d - IN_HAND.goalSide,
  )
}
export const IN_HAND = { near: 2.6, goalSide: 0.5 }

/**
 * Two beaten men after the same carrier (the user's video, 2026-12-21: shoulder to shoulder beside him,
 * neither in his way): the nearer one goes at him, this is the other. He leaves the duel and runs straight
 * for the front of our goal, `inside` m to the far side of the carrier's way from his teammate; until
 * he is `past` m nearer our goal than him he keeps `apart` m to his side.
 */
export const SECOND_RECOVERY = { near: 5, depth: 3, inside: 0.8, apart: 1.8, past: 0.6 }

/** The front of our goal, for the second of two beaten men (`SECOND_RECOVERY`); null for any other. */
export function secondRecoverySpot(state: MatchState, p: PlayerState, owner: PlayerState): Vec2 | null {
  const ownGoal = { x: 0, y: -state.teams[p.team].attackDir * COURT.halfLength }
  const d = dist(p.pos, owner.pos)
  const first = state.players.find(
    (m) =>
      m.team === p.team &&
      m.id !== p.id &&
      m.role !== 'GK' &&
      !m.offCourt &&
      m.aiState === 'press' &&
      dist(m.pos, owner.pos) < SECOND_RECOVERY.near &&
      (dist(m.pos, owner.pos) < d || (dist(m.pos, owner.pos) === d && m.id < p.id)),
  )
  if (!first || dist(owner.pos, ownGoal) < SECOND_RECOVERY.depth + 2) return null
  const way = normalize(sub(ownGoal, owner.pos))
  const off = sub(p.pos, first.pos)
  const gap = Math.hypot(off.x, off.y)
  if (gap < SECOND_RECOVERY.apart && off.x * way.x + off.y * way.y < SECOND_RECOVERY.past) {
    const across = Math.sign(off.x * -way.y + off.y * way.x) || 1
    const wide = across * (SECOND_RECOVERY.apart - gap) * 3
    return addScaled(addScaled(p.pos, way, 6), { x: -way.y, y: way.x }, wide)
  }
  const side = Math.sign((first.pos.x - owner.pos.x) * -way.y + (first.pos.y - owner.pos.y) * way.x) || 1
  const front = addScaled(ownGoal, way, -SECOND_RECOVERY.depth)
  return addScaled(front, { x: -way.y, y: way.x }, -side * SECOND_RECOVERY.inside)
}

/** Nobody (no outfield defender) stands in the carrier's way to our goal. */
export function wayToGoalOpen(state: MatchState, team: TeamId, owner: PlayerState): boolean {
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  const d = dist(owner.pos, ownGoal)
  return !state.players.some(
    (p) =>
      p.team === team &&
      p.role !== 'GK' &&
      dist(p.pos, ownGoal) < d - 0.3 &&
      dist(closestOnSegment(owner.pos, ownGoal, p.pos).point, p.pos) < 1.8,
  )
}

/**
 * Cover defender: when an opponent carries the ball in our half (within 28 m of goal) and the first
 * defender (usually the pivot at the top of the diamond) is beaten — not goal-side of him or more than
 * 3.5 m away — the next defender who can get goal-side of the carrier fastest goes to help: an ala, or
 * the fixo if nobody is near him.
 */
export function pickHelper(state: MatchState, team: TeamId, winnerId: number | null): number | null {
  // (Lab drill defence: no second man to the ball.)
  if (state.phase !== 'play' || state.drill) return null
  const ball = state.ball
  const owner = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  if (!owner || owner.team === team || ball.inHands || owner.role === 'GK') return null
  const ownGoal = { x: 0, y: -state.teams[team].attackDir * COURT.halfLength }
  const carrierToGoal = dist(owner.pos, ownGoal)
  const transition = state.defTransition[team]
  // A second man goes to the ball only in our own half (also in a counter-attack against us: further
  // up the court the others stay with their men or recover into shape instead).
  // A pressing trigger (back pass, back to goal, poor touch, touch line): a second man comes to trap
  // him anywhere the team reacts.
  // Men are kept marked: a second man goes to the ball only to trap the carrier against the touch
  // line (a pressing trigger), or near our goal when the carrier has got past the first defender.
  const jump = pressTriggerActive(state, team) && state.pressTrigger[team]!.kind === 'touchline'
  // The way to our goal is open: somebody has to come across, whoever can be in it first, even from
  // his own man (the support player is left free then).
  if (carrierToGoal < 18 && wayToGoalOpen(state, team, owner) && !inHand(state, team, owner)) {
    const man = twoVersusOne(state, team)?.defender.id
    let first: PlayerState | null = null
    let firstT = Infinity
    for (const d of state.players) {
      if (d.team !== team || d.role === 'GK' || d.id === winnerId || d.id === state.controlledId) continue
      if (d.id === man) continue
      const t = estimateTimeToReach(d, recoverSpot(state, d, owner)) + (beatenBy(state, d, owner) ? 0.6 : 0)
      // (The one already on his way keeps the job unless somebody is clearly quicker.)
      const keep = d.aiState === 'press' ? 0.25 : 0
      if (t - keep < firstT) {
        firstT = t - keep
        first = d
      }
    }
    if (first) return first.id
  }
  if (carrierToGoal > 14 && !jump) return null
  if (winnerId !== null && !jump) {
    const w = state.players[winnerId]!
    // Level with the carrier still counts (margin, so the help does not flicker on and off).
    const goalSide = dist(w.pos, ownGoal) < carrierToGoal + 0.4
    if (goalSide) return null
  }
  const spot = addScaled(owner.pos, normalize(sub(ownGoal, owner.pos)), 1.5)
  let best: PlayerState | null = null
  let bestT = Infinity
  for (const d of state.players) {
    if (d.team !== team || d.role === 'GK' || d.id === winnerId || d.id === state.controlledId) continue
    // The trap on a pressing trigger is the alas' job: the pivot stays the screen in the middle.
    if (jump && defensiveRole(state, d) === 'PIVOT') continue
    // Never leave a man who is making a run at our goal.
    if (d.aiMarkId !== null && isRunningAtGoal(state, d, state.players[d.aiMarkId]!)) continue
    if (twoVersusOne(state, team)?.defender.id === d.id) continue
    // The fixo only steps out if no opponent is near him (he would leave a man free in front of goal).
    if (defensiveRole(state, d) === 'FIXO' && !transition) {
      let near = false
      for (const o of state.players)
        if (o.team !== team && o.role !== 'GK' && o.id !== owner.id && dist(o.pos, d.pos) < 4) near = true
      if (near) continue
    }
    const t = estimateTimeToReach(d, spot)
    if (t < bestT) {
      bestT = t
      best = d
    }
  }
  return best ? best.id : null
}
