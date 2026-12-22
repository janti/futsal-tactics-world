/** Restart behaviour: takers and the positions of everybody else at set pieces. */
import { clamp } from '../core/math/scalar'
import type { SeededRandom } from '../core/random/SeededRandom'
import { closestOnSegment, dist, sub, type Vec2 } from '../core/math/vec2'
import { ROUTINE_MOVE_SPEED } from '../simulation/Tactics'
import { laneOpenness, predictPassTarget } from '../physics/PassingPhysics'
import type { MatchState, PlayerState } from '../simulation/MatchState'
import { CHIP, COURT, PASS, PENALTY_KICK, RESTART } from '../simulation/SimulationConfig'
import { dynamicAnchor } from './positioning/Formation'
import {
  clampRestartAim,
  kickLegalSpot,
  penaltyKeeperSpot,
  restartRingSpot,
  restartTakerSpot,
} from '../simulation/RestartGeometry'
import {
  type AIActions,
  GOAL_CLEARANCE_ALA_DROP,
  GOAL_CLEARANCE_LIFT,
  kickoffAnchor,
  kickoffWay,
  outsideClearanceArea,
} from './common'
import { walkTo } from './movement'
import { markingPosition } from './team/defending'
import {
  customRoutineOf,
  routineDoneAt,
  routineSpotAt,
  setPieceKind,
  setPieceRoutine,
  type RoutineRole,
} from './team/attacking'
import { ROUTINE_TAKER } from '../simulation/Tactics'
import { startRoutinePasses } from './team/rotations'
import { CALLED_RUN } from './player/calledRun'
import { flyingKeeperMode } from './team/flyingKeeper'
import { bestPassOption, passInterceptable } from './passing'

export function restartBehaviour(
  state: MatchState,
  p: PlayerState,
  actions: AIActions,
  rng: SeededRandom,
  dt: number,
): void {
  const r = state.restart!
  if (r.takerId === p.id) {
    // (The run-up to his shot under way: the simulation moves him.)
    if (r.runUp) return
    if (r.ready && state.ball.ownerId === p.id) {
      // Kick-in / corner / kick-off: the ball must be kicked, never dribbled. Pick a pass in time.
      p.moveIntent = { x: 0, y: 0 }
      p.aiHoldTimer += dt
      // Direct free kick in range: straight at goal, to the side away from the keeper. A penalty or
      // DFKSAF is always shot; the side is picked once.
      if (r.kick && r.shotSide === undefined) r.shotSide = rng.chance(0.5) ? 1 : -1
      const shot = r.type === 'freeKick' && r.direct ? freeKickShot(state, p, r.spot, r.shotSide) : null
      if (shot) {
        r.aimDir = clampRestartAim(state, r, shot)
        const inPlace = dist(p.pos, restartTakerSpot(state, r)) < 0.15
        // (Early enough for the run-up within the four seconds.)
        if ((p.aiHoldTimer >= 0.7 && inPlace) || r.readyTimer > 2.2) {
          if (r.kick) {
            // (The sideways part of the direction picks the corner, see `planShot`.)
            const side = Math.sign(shot.x) || r.shotSide!
            const fwd = state.teams[p.team].attackDir
            actions.shoot(p, { x: side * FREE_KICK_SHOT.kickLateral, y: fwd }, FREE_KICK_SHOT.kickPower)
          } else actions.shoot(p, r.aimDir, 0.95)
        }
        return
      }
      let best = bestPassOption(state, p, rng)
      // Set-piece routine: once the movement has started, play the most open of the runners (the man
      // the routine is for first: the runner to the back post or inside, the short man, the pivot coming
      // out, then the deep man; the screen is not played).
      const routine = setPieceRoutine(state, p.team)
      let shooter: PlayerState | null = null
      // The runner at a free kick gets a lofted ball over the men in front of the ball to the back post:
      // only the room round him counts, not the lane. (Not at corners: no chips into the middle there.)
      // (Not in a 5 v 4 with the flying keeper: the ball stays on the floor there, the user 2026-12-08.)
      const lofted = (q: { id: number } | undefined) =>
        r.type === 'freeKick' &&
        !flyingKeeperMode(state, p.team) &&
        !!q &&
        routine?.find((rr) => rr.id === q.id)?.role === 'runner'
      const kind = setPieceKind(state, p.team)
      const own = kind ? customRoutineOf(state, p.team, kind, r.routine) : null
      // A drawn routine with its passes chosen: the first of them, once the men have started.
      const chosenId = own?.passes?.length ? r.routineIds?.[own.passes[0]!] : undefined
      const chosen = chosenId !== undefined ? state.players[chosenId]! : null
      if (chosen) {
        best = { player: chosen, score: 1 }
        if (own!.passes!.length === 1 && own!.slots[own!.passes![0]!]!.role !== 'deep') shooter = chosen
      } else if (routine && r.readyTimer > 1.1) {
        let bestS = -Infinity
        for (const rr of routine) {
          if (rr.role === 'screen') continue
          const q = state.players[rr.id]!
          const lane = lofted(q) ? 1 : laneOpenness(state, p.team, r.spot, q.pos)
          if (!lofted(q) && (lane < 0.6 || passInterceptable(state, p.team, r.spot, q.pos))) continue
          let space = Infinity
          for (const o of state.players)
            if (o.team !== p.team && o.role !== 'GK')
              // The human player reads a set piece well: he counts as closer than he is.
              space = Math.min(space, dist(o.pos, q.pos) - (o.id === state.controlledId ? 0.8 : 0))
          // Enough room is enough: the short man and the pivot are preferred (they can shoot).
          if (space < 1.1) continue
          const pref = ROUTINE_PREF[rr.role]
          const sc = Math.min(lane, 2) * 0.5 + Math.min(space, 2.5) * 0.5 + pref
          if (sc > bestS) {
            bestS = sc
            shooter = rr.role === 'deep' ? null : q
            best = { player: q, score: sc }
          }
        }
      }
      // The screen is not played (he is blocking), unless nobody else is left at the very end.
      const screenId = routine?.find((rr) => rr.role === 'screen')?.id
      if (best && !chosen && best.player.id === screenId) best = null
      // Late on (the four seconds running out) the aim is frozen so he is lined up behind the ball
      // when he has to kick it; the receiver is the teammate on that line.
      if (r.readyTimer >= 2.1) {
        let bestCos = -Infinity
        for (const t of state.players) {
          if (t.team !== p.team || t.id === p.id || t.offCourt || (t.id === screenId && r.readyTimer < 2.8))
            continue
          const to = sub(t.pos, r.spot)
          const l = Math.hypot(to.x, to.y)
          if (l < 1) continue
          const cos = (to.x * r.aimDir.x + to.y * r.aimDir.y) / (l * Math.hypot(r.aimDir.x, r.aimDir.y))
          if (cos > bestCos) {
            bestCos = cos
            best = { player: t, score: 0 }
          }
        }
      } else if (best) {
        // Aim where the receiver will meet the ball: the taker steps round the ball to stand behind
        // it on that line.
        const meet = predictPassTarget(p, best.player, false, state.teams[p.team].attackDir)
        r.aimDir = clampRestartAim(state, r, sub(meet, r.spot))
        p.faceTarget = best.player.pos
      }
      // A ball an opponent (above all the human player) could cut out is not played while there is
      // time: the receivers keep moving to get free.
      const unsafe =
        !!best && !lofted(best.player) && passInterceptable(state, p.team, r.spot, best.player.pos)
      // An own routine waits (within the four seconds) until its men have made their moves.
      const wait =
        r.type === 'kickoff' ? 0.5 : own ? clamp(routineDoneAt(own), 1.8, 2.6) : routine ? 1.8 : 0.9
      // Kick only once he stands behind the ball on the aim line (he walks round it when re-aiming).
      // Never let the four-second limit run out: after 2.6 s the ball goes regardless.
      const hurry = r.readyTimer > 2.8
      // (A teammate walking past right in front of the ball would take it off his foot: let him by.)
      const inTheWay =
        !!best &&
        state.players.some((m) => {
          if (m.team !== p.team || m.id === p.id || m.id === best.player.id || m.offCourt) return false
          return (
            dist(m.pos, r.spot) < 2 && dist(closestOnSegment(r.spot, best.player.pos, m.pos).point, m.pos) < 1
          )
        })
      const inPlace = dist(p.pos, restartTakerSpot(state, r)) < 0.15
      if (best && ((p.aiHoldTimer >= wait && inPlace && !unsafe && !inTheWay) || hurry)) {
        // An own routine's taker makes his moves once he has played it (worked out before the kick,
        // while the restart and its spot are still there): run one after the other, exactly.
        const legs = (own?.takerPath ?? []).map((m) => routineSpotAt(state, p.team, m))
        // (... and the ball goes on along the drawn passes, the men at their last spots.)
        const queue = (own?.passes ?? []).map((k) => (k === ROUTINE_TAKER ? p.id : r.routineIds![k]!))
        const spots = own
          ? [
              ...own.slots.map((s, k) => ({ id: r.routineIds![k]!, at: s.path.at(-1) ?? s.start })),
              ...(own.takerPath.length ? [{ id: p.id, at: own.takerPath.at(-1)! }] : []),
            ].map((s) => ({ id: s.id, target: routineSpotAt(state, p.team, s.at) }))
          : []
        const runOn = () => {
          if (queue.length > 1 && best!.player.id === queue[0])
            startRoutinePasses(state, p.team, queue[0]!, queue.slice(1), spots)
          if (!legs.length || state.ball.ownerId === p.id) return
          let length = 0
          for (let k = 0; k < legs.length; k++) length += dist(k ? legs[k - 1]! : p.pos, legs[k]!)
          const time = Math.max(CALLED_RUN.time, length / ROUTINE_MOVE_SPEED + 1.5)
          p.aiState = 'run'
          p.aiRunTarget = legs[0]!
          p.aiTarget = legs[0]!
          p.aiRunTimer = time
          p.aiRunCooldown = Math.max(p.aiRunCooldown, 9)
          state.calledRun = { id: p.id, until: state.time + time, legs: legs.slice(1) }
        }
        if (routine && routine.some((rr) => rr.id === best!.player.id)) {
          // The routine ball is played firmly so it beats a marker; the short man and the pivot strike
          // it first time if they are in range.
          if (shooter) shooter.aiSetPieceTimer = 2.5
          if (lofted(best.player)) {
            const d = dist(best.player.pos, r.spot)
            actions.chip(
              p,
              r.aimDir,
              clamp((d - CHIP.minDistance) / (CHIP.maxDistance - CHIP.minDistance), 0, 1),
            )
            runOn()
            return
          }
          const arrival = clamp(dist(best.player.pos, r.spot) * 0.9, 6.5, PASS.setPieceArrival)
          actions.pass(p, r.aimDir, false, best.player, undefined, arrival)
        } else actions.pass(p, r.aimDir, false, best.player)
        runOn()
      }
      return
    }
    // A tired team's free kick: hold back first so tired players can be changed (`r.wait`).
    if (r.wait !== undefined && r.timer < r.wait) {
      p.moveIntent = { x: 0, y: 0 }
      p.faceTarget = r.spot
      return
    }
    // Walk to the taker's spot behind the ball (the ball ends up in front of him on the line).
    const spot = restartTakerSpot(state, r)
    walkTo(p, spot, dist(p.pos, spot) > 4)
    p.faceTarget = r.type === 'kickoff' ? null : { x: 0, y: 0 }
    return
  }
  let target: Vec2
  if (r.kick) {
    target = kickSpot(state, p)
  } else if (r.type === 'kickoff') {
    target = kickoffAnchor(state, p)
  } else {
    const mode = r.team === p.team ? 'attack' : 'defend'
    const dir = state.teams[p.team].attackDir
    const tt = state.teams[p.team].tactics
    target = dynamicAnchor(p.role, mode, dir, r.spot, tt.formation, tt.customShape)
    // Goal clearance: the alas start a metre deeper so the keeper has an easier angle out to the wing.
    if (r.type === 'goalClearance' && r.team === p.team && (p.role === 'ALA_L' || p.role === 'ALA_R'))
      target = { x: target.x, y: target.y - dir * GOAL_CLEARANCE_ALA_DROP }
    // (The whole shape a little higher than the anchors, so the movement starts from the right height.)
    if (r.type === 'goalClearance' && r.team === p.team && p.role !== 'GK')
      target = { x: target.x, y: target.y + dir * GOAL_CLEARANCE_LIFT }
    const mine = p.role !== 'GK' ? setPieceRoutine(state, r.team)?.find((rr) => rr.id === p.id) : undefined
    const routineSpot = mine?.spot
    if (routineSpot && r.team === p.team) {
      target = routineSpot
      // The human takes it: whoever of the routine's runners he plays strikes it first time if he can
      // (the computer taker marks the man he plays himself).
      if (r.takerId === state.controlledId && r.ready && mine.role !== 'deep' && mine.role !== 'screen')
        p.aiSetPieceTimer = 2.5
    } else if (r.team !== p.team && r.type === 'corner') target = cornerDefenceSpot(state, p, r.spot)
    else if (r.team !== p.team && p.role !== 'GK' && r.type === 'freeKick') {
      // A free kick in shooting range: the two-man wall and a man on each post; anywhere else the whole
      // team goal-side of the ball (the user, 2026-12-07).
      const own = { x: 0, y: -dir * COURT.halfLength }
      if (freeKickThreat(state, r.spot, own)) target = freeKickDefenceSpot(state, p, r.spot, own)
      else if ((target.y - r.spot.y) * dir > -FREE_KICK_DEFENCE.goalSide)
        target = { x: target.x, y: r.spot.y - dir * FREE_KICK_DEFENCE.goalSide }
    } else if (r.team !== p.team && p.role !== 'GK' && r.type === 'kickIn')
      target = markingPosition(state, p, [])
    if (r.team !== p.team && p.role === 'GK' && r.type === 'freeKick') {
      // Free kick near goal: the keeper stays on his line between the posts.
      target = { x: clamp(r.spot.x * 0.3, -1, 1), y: -dir * (COURT.halfLength - 0.4) }
    } else if (r.team !== p.team) {
      // (Next to a touchline the push away from the ball does not take him off the court; the goal
      // line is handled below.)
      // (The wall is already on the 5 m ring: not pushed round it.)
      if (!(r.type === 'freeKick' && freeKickThreat(state, r.spot, { x: 0, y: -dir * COURT.halfLength })))
        target = restartRingSpot(target, r.spot, RESTART.opponentDistance + 0.3, false)
      // Pushed back over the own goal line (free kick on the area line): stand on the goal line
      // between the posts instead, which the rules allow.
      if (target.y * -dir > COURT.halfLength - 0.4)
        target = { x: clamp(target.x, -1.3, 1.3), y: -dir * (COURT.halfLength - 0.4) }
    }
  }
  // (The Tactical Lab: the defenders of a drawn set piece stand where they are drawn.)
  if (r.team !== p.team && state.labSpots?.[p.id]) target = { ...state.labSpots[p.id]! }
  // Goal clearance: everybody but the keeper taking it keeps out of his penalty area.
  if (r.type === 'goalClearance' && p.role !== 'GK') target = outsideClearanceArea(state, target, r.team)
  p.aiTarget = target
  const back = r.type === 'kickoff' ? kickoffWay(state, p, target) : target
  // (At a run until he is out of the circle and in his own half: everybody waits for him.)
  const hurry =
    r.type === 'kickoff' &&
    r.team !== p.team &&
    p.role !== 'GK' &&
    (p.pos.y * state.teams[p.team].attackDir > 0 || Math.hypot(p.pos.x, p.pos.y) < COURT.centerCircleRadius)
  walkTo(p, back === target ? aroundTaker(state, p, target) : back, hurry || dist(p.pos, target) > 6)
  p.faceTarget = dist(p.pos, target) < 3 ? state.ball.pos : null
}

/** The taker's preference among the routine's men (the screen is never played). */
const ROUTINE_PREF: Record<RoutineRole, number> = { runner: 1.5, short: 1.3, pivot: 1.0, deep: 0, screen: 0 }

/**
 * Defending a corner: a "Y". The gate - one man on the 5 m line in front of the near post closing the
 * ball along the goal line, one higher up on the penalty-area arc closing the ball into the area -
 * one man in the middle a little deeper, one at the back post; the keeper just in front of his near
 * post. Zonal until the kick; with the ball in play the normal man-to-man marking takes over.
 * Offsets in metres from the corner spot (inward along the goal line, out from it).
 */
export const CORNER_DEFENCE = {
  gateNear: { along: 5.25, out: 0.9 },
  /** On the penalty-area arc round the near post, this many degrees up from the goal line. */
  gateArcAngle: 50,
  /** Middle and back post: across from the middle of the goal (towards the ball side) and off the line. */
  middle: { x: 0.6, out: 3.4 },
  // (The foot of the Y: in front of the back post, off the line, not on the post. The user, 2026-12-07:
  // before -1.6 / 1.2, right at the post.)
  backPost: { x: -0.9, out: 2.6 },
  keeper: { x: 1.1, out: 0.5 },
} as const

/**
 * Defending a free kick. In shooting range (`range` m from the goal and not from a tight angle): a
 * two-man wall on the 5 m ring on the line from the ball to the middle of the goal, and a man in front
 * of each post. Elsewhere every outfield man stands at least `goalSide` m nearer his own goal than the
 * ball.
 */
export const FREE_KICK_DEFENCE = {
  range: 14,
  /** Off the goal line at least this far out from the middle (|y| from the line, m) to count. */
  minFacing: 0.45,
  /** The two in the wall: this far each side of the line to the goal (m). */
  wallHalfGap: 0.35,
  /** The post men: this far in from each post and out from the line (m). */
  post: { in: 0.3, out: 0.6 },
  goalSide: 1.5,
} as const

/** The free kick at `spot` is in shooting range of the goal `own` (see FREE_KICK_DEFENCE). */
export function freeKickThreat(state: MatchState, spot: Vec2, own: Vec2): boolean {
  const r = state.restart
  if (!r || r.type !== 'freeKick') return false
  const d = dist(spot, own)
  return (
    d <= FREE_KICK_DEFENCE.range &&
    Math.abs(spot.y - own.y) / Math.max(d, 1e-6) >= FREE_KICK_DEFENCE.minFacing
  )
}

/** This player's spot in the free-kick defence in shooting range (see FREE_KICK_DEFENCE). */
export function freeKickDefenceSpot(state: MatchState, p: PlayerState, spot: Vec2, own: Vec2): Vec2 {
  const F = FREE_KICK_DEFENCE
  const to = sub(own, spot)
  const len = Math.max(Math.hypot(to.x, to.y), 1e-6)
  const u = { x: to.x / len, y: to.y / len }
  const n = { x: -u.y, y: u.x }
  const ring = RESTART.opponentDistance + 0.3
  const w = { x: spot.x + u.x * ring, y: spot.y + u.y * ring }
  const out = -Math.sign(own.y) || 1
  const postX = COURT.goalHalfWidth - F.post.in
  return assignSlot(state, p, [
    { x: w.x + n.x * F.wallHalfGap, y: w.y + n.y * F.wallHalfGap },
    { x: w.x - n.x * F.wallHalfGap, y: w.y - n.y * F.wallHalfGap },
    { x: postX, y: own.y + out * F.post.out },
    { x: -postX, y: own.y + out * F.post.out },
  ])
}

/** This player's spot in the corner defence (see CORNER_DEFENCE). */
export function cornerDefenceSpot(state: MatchState, p: PlayerState, spot: Vec2): Vec2 {
  const side = Math.sign(spot.x) || 1 // the corner's side
  const out = -Math.sign(spot.y) || 1 // from the goal line into the court
  const lineY = Math.sign(spot.y) * COURT.halfLength
  const C = CORNER_DEFENCE
  if (p.role === 'GK') return { x: side * C.keeper.x, y: lineY + out * C.keeper.out }
  const slots: Vec2[] = [
    { x: spot.x - side * C.gateNear.along, y: lineY + out * C.gateNear.out },
    {
      x: side * (COURT.goalHalfWidth + COURT.penaltyAreaRadius * Math.cos((C.gateArcAngle * Math.PI) / 180)),
      y: lineY + out * COURT.penaltyAreaRadius * Math.sin((C.gateArcAngle * Math.PI) / 180),
    },
    { x: side * C.middle.x, y: lineY + out * C.middle.out },
    { x: side * C.backPost.x, y: lineY + out * C.backPost.out },
  ]
  return assignSlot(state, p, slots)
}

/**
 * The team's outfield men (the controlled one too: he keeps a slot so the others fill the rest), each
 * to a slot: the assignment with the least total walking. `p`'s slot (the third one if he has none).
 */
function assignSlot(state: MatchState, p: PlayerState, slots: Vec2[]): Vec2 {
  const men = state.players.filter((q) => q.team === p.team && q.role !== 'GK' && !q.offCourt)
  let best: number[] = []
  let bestCost = Infinity
  const rec = (i: number, used: number[], cost: number) => {
    if (cost >= bestCost) return
    if (i === men.length) {
      bestCost = cost
      best = [...used]
      return
    }
    for (let k = 0; k < slots.length; k++) {
      if (used.includes(k)) continue
      used.push(k)
      rec(i + 1, used, cost + dist(men[i]!.pos, slots[k]!))
      used.pop()
    }
  }
  rec(0, [], 0)
  const k = best[men.findIndex((q) => q.id === p.id)]
  return k !== undefined ? slots[k]! : slots[2]!
}

/** Direct free kicks are shot from at most this far (m), and not from a tighter angle than this. */
export const FREE_KICK_SHOT = {
  range: 12,
  minFacing: 0.55,
  postAim: 1.1,
  /** Penalty and DFKSAF: a placed shot (scores about 68 % from 6 m, 30 % from 10 m), and the sideways part of the aim that picks the corner. */
  kickPower: 0.32,
  kickLateral: 0.5,
} as const

/**
 * The direction of a direct free-kick shot, or null when it is too far or too wide to shoot. With
 * `side` (a penalty or DFKSAF) it is always shot, at that side unless the keeper is off-centre.
 */
export function freeKickShot(state: MatchState, p: PlayerState, spot: Vec2, side?: 1 | -1): Vec2 | null {
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  const d = Math.hypot(spot.x, goalY - spot.y)
  if (
    side === undefined &&
    (d > FREE_KICK_SHOT.range || ((goalY - spot.y) * dir) / d < FREE_KICK_SHOT.minFacing)
  )
    return null
  const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK')
  const aim =
    keeper && Math.abs(keeper.pos.x) > 0.15 ? -Math.sign(keeper.pos.x) : (side ?? (-Math.sign(spot.x) || 1))
  return sub({ x: aim * FREE_KICK_SHOT.postAim, y: goalY }, spot)
}

/**
 * Penalty and DFKSAF, everybody but the taker: the defending keeper on his line (penalty) or off it
 * between the ball and the goal, 5 m from the ball (DFKSAF); the others on an arc behind the ball,
 * 5 m away, the kicking team wide to follow up a rebound, the defenders inside them.
 */
export const KICK_SLOTS = {
  /** Degrees from straight back (away from the goal) and distance beyond the 5 m. */
  attack: [
    { angle: 80, extra: 0.6 },
    { angle: -80, extra: 0.6 },
    { angle: 0, extra: 4 },
  ],
  defend: [
    { angle: 55, extra: 0.6 },
    { angle: -55, extra: 0.6 },
    { angle: 25, extra: 0.8 },
    { angle: -25, extra: 0.8 },
  ],
  /** DFKSAF: the keeper this far off his line at most. */
  keeperOut: 1.2,
} as const

function kickSpot(state: MatchState, p: PlayerState): Vec2 {
  const r = state.restart!
  const dir = state.teams[r.team].attackDir
  const goal = { x: 0, y: dir * COURT.halfLength }
  if (p.role === 'GK') {
    if (p.team !== r.team) {
      if (r.kick === 'penalty') return penaltyKeeperSpot(state, r, { x: 0, y: 0 })
      const to = sub(r.spot, goal)
      const l = Math.hypot(to.x, to.y)
      const out = clamp(l - PENALTY_KICK.distance - 0.3, 0.3, KICK_SLOTS.keeperOut)
      return { x: goal.x + (to.x / l) * out, y: goal.y + (to.y / l) * out }
    }
    return kickLegalSpot(state, r, { x: 0, y: -dir * (COURT.halfLength - 1) })
  }
  const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK' && q.id !== r.takerId)
  const slots = p.team === r.team ? KICK_SLOTS.attack : KICK_SLOTS.defend
  const slot =
    slots[
      Math.max(
        0,
        mates.findIndex((q) => q.id === p.id),
      ) % slots.length
    ]!
  const a = (slot.angle * Math.PI) / 180
  const back = { x: 0, y: -dir }
  const rad = PENALTY_KICK.distance + slot.extra
  const c = {
    x: r.spot.x + (back.x * Math.cos(a) - back.y * Math.sin(a)) * rad,
    y: r.spot.y + (back.x * Math.sin(a) + back.y * Math.cos(a)) * rad,
  }
  return kickLegalSpot(state, r, c)
}

/**
 * A team-mate walking to his spot goes round the taker standing at the ball instead of walking into
 * him (the bump would knock the taker off the ball).
 */
function aroundTaker(state: MatchState, p: PlayerState, target: Vec2): Vec2 {
  const r = state.restart!
  if (r.takerId === p.id) return target
  const t = state.players[r.takerId]!
  if (t.team !== p.team || dist(t.pos, p.pos) > 3) return target
  const to = sub(target, p.pos)
  const l = Math.hypot(to.x, to.y)
  if (l < 0.3) return target
  const n = { x: to.x / l, y: to.y / l }
  const along = (t.pos.x - p.pos.x) * n.x + (t.pos.y - p.pos.y) * n.y
  if (along <= 0 || along >= l) return target
  const side = (t.pos.x - p.pos.x) * -n.y + (t.pos.y - p.pos.y) * n.x
  if (Math.abs(side) > 0.9) return target
  const s = side > 0 ? -1 : 1 // pass on the side away from him
  return { x: t.pos.x - n.y * s * 1.1, y: t.pos.y + n.x * s * 1.1 }
}
