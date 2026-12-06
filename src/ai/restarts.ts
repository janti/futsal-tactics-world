/** Restart behaviour: takers and the positions of everybody else at set pieces. */
import { clamp } from '../core/math/scalar'
import type { SeededRandom } from '../core/random/SeededRandom'
import { dist, sub, type Vec2 } from '../core/math/vec2'
import { laneOpenness, predictPassTarget } from '../physics/PassingPhysics'
import type { MatchState, PlayerState } from '../simulation/MatchState'
import { COURT, PASS, RESTART } from '../simulation/SimulationConfig'
import { dynamicAnchor } from './positioning/Formation'
import { clampRestartAim, restartRingSpot, restartTakerSpot } from '../simulation/RestartGeometry'
import { type AIActions, GOAL_CLEARANCE_ALA_DROP, kickoffAnchor, outsideClearanceArea } from './common'
import { walkTo } from './movement'
import { markingPosition } from './team/defending'
import { setPieceRoutine } from './team/attacking'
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
    if (r.ready && state.ball.ownerId === p.id) {
      // Kick-in / corner / kick-off: the ball must be kicked, never dribbled. Pick a pass in time.
      p.moveIntent = { x: 0, y: 0 }
      p.aiHoldTimer += dt
      // Direct free kick in range: straight at goal, to the side away from the keeper.
      const shot = r.type === 'freeKick' && r.direct ? freeKickShot(state, p, r.spot) : null
      if (shot) {
        r.aimDir = clampRestartAim(state, r, shot)
        const inPlace = dist(p.pos, restartTakerSpot(state, r)) < 0.15
        if ((p.aiHoldTimer >= 0.7 && inPlace) || r.readyTimer > 2.8) actions.shoot(p, r.aimDir, 0.95)
        return
      }
      let best = bestPassOption(state, p, rng)
      // Set-piece routine: once the movement has started, play the most open of the three runners
      // (the short man first, then the pivot coming out, then the deep man).
      const routine = setPieceRoutine(state, p.team)
      let shooter: PlayerState | null = null
      if (routine && r.readyTimer > 1.1) {
        let bestS = -Infinity
        for (const rr of routine) {
          const q = state.players[rr.id]!
          const lane = laneOpenness(state, p.team, r.spot, q.pos)
          if (lane < 0.6 || passInterceptable(state, p.team, r.spot, q.pos)) continue
          let space = Infinity
          for (const o of state.players)
            if (o.team !== p.team && o.role !== 'GK')
              // The human player reads a set piece well: he counts as closer than he is.
              space = Math.min(space, dist(o.pos, q.pos) - (o.id === state.controlledId ? 0.8 : 0))
          // Enough room is enough: the short man and the pivot are preferred (they can shoot).
          if (space < 1.1) continue
          const pref = rr.role === 'short' ? 1.3 : rr.role === 'pivot' ? 1.0 : 0
          const sc = Math.min(lane, 2) * 0.5 + Math.min(space, 2.5) * 0.5 + pref
          if (sc > bestS) {
            bestS = sc
            shooter = rr.role === 'deep' ? null : q
            best = { player: q, score: sc }
          }
        }
      }
      // Late on (the four seconds running out) the aim is frozen so he is lined up behind the ball
      // when he has to kick it; the receiver is the teammate on that line.
      if (r.readyTimer >= 2.1) {
        let bestCos = -Infinity
        for (const t of state.players) {
          if (t.team !== p.team || t.id === p.id) continue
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
      const unsafe = !!best && passInterceptable(state, p.team, r.spot, best.player.pos)
      const wait = r.type === 'kickoff' ? 0.5 : routine ? 1.8 : 0.9
      // Kick only once he stands behind the ball on the aim line (he walks round it when re-aiming).
      // Never let the four-second limit run out: after 2.6 s the ball goes regardless.
      const hurry = r.readyTimer > 2.8
      const inPlace = dist(p.pos, restartTakerSpot(state, r)) < 0.15
      if (best && ((p.aiHoldTimer >= wait && inPlace && !unsafe) || hurry)) {
        if (routine && routine.some((rr) => rr.id === best!.player.id)) {
          // The routine ball is played firmly so it beats a marker; the short man and the pivot strike
          // it first time if they are in range.
          if (shooter) shooter.aiSetPieceTimer = 2.5
          const arrival = clamp(dist(best.player.pos, r.spot) * 0.9, 6.5, PASS.setPieceArrival)
          actions.pass(p, r.aimDir, false, best.player, undefined, arrival)
        } else actions.pass(p, r.aimDir, false, best.player)
      }
      return
    }
    // Walk to the taker's spot behind the ball (the ball ends up in front of him on the line).
    const spot = restartTakerSpot(state, r)
    walkTo(p, spot, dist(p.pos, spot) > 4)
    p.faceTarget = r.type === 'kickoff' ? null : { x: 0, y: 0 }
    return
  }
  let target: Vec2
  if (r.type === 'kickoff') {
    target = kickoffAnchor(state, p)
  } else {
    const mode = r.team === p.team ? 'attack' : 'defend'
    const dir = state.teams[p.team].attackDir
    target = dynamicAnchor(p.role, mode, dir, r.spot, state.teams[p.team].tactics.formation)
    // Goal clearance: the alas start a metre deeper so the keeper has an easier angle out to the wing.
    if (r.type === 'goalClearance' && r.team === p.team && (p.role === 'ALA_L' || p.role === 'ALA_R'))
      target = { x: target.x, y: target.y - dir * GOAL_CLEARANCE_ALA_DROP }
    const routineSpot =
      p.role !== 'GK' ? setPieceRoutine(state, r.team)?.find((rr) => rr.id === p.id)?.spot : undefined
    if (routineSpot && r.team === p.team) target = routineSpot
    else if (r.team !== p.team && p.role !== 'GK' && (r.type === 'kickIn' || r.type === 'corner'))
      target = markingPosition(state, p, [])
    if (r.team !== p.team && p.role === 'GK' && r.type === 'freeKick') {
      // Free kick near goal: the keeper stays on his line between the posts.
      target = { x: clamp(r.spot.x * 0.3, -1, 1), y: -dir * (COURT.halfLength - 0.4) }
    } else if (r.team !== p.team) {
      // (Next to a touchline the push away from the ball does not take him off the court; the goal
      // line is handled below.)
      target = restartRingSpot(target, r.spot, RESTART.opponentDistance + 0.3, false)
      // Pushed back over the own goal line (free kick on the area line): stand on the goal line
      // between the posts instead, which the rules allow.
      if (target.y * -dir > COURT.halfLength - 0.4)
        target = { x: clamp(target.x, -1.3, 1.3), y: -dir * (COURT.halfLength - 0.4) }
    }
  }
  // Goal clearance: everybody but the keeper taking it keeps out of his penalty area.
  if (r.type === 'goalClearance' && p.role !== 'GK') target = outsideClearanceArea(state, target, r.team)
  p.aiTarget = target
  walkTo(p, target, dist(p.pos, target) > 6)
  p.faceTarget = dist(p.pos, target) < 3 ? state.ball.pos : null
}

/** Direct free kicks are shot from at most this far (m), and not from a tighter angle than this. */
export const FREE_KICK_SHOT = { range: 12, minFacing: 0.55, postAim: 1.1 } as const

/** The direction of a direct free-kick shot, or null when it is too far or too wide to shoot. */
export function freeKickShot(state: MatchState, p: PlayerState, spot: Vec2): Vec2 | null {
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  const d = Math.hypot(spot.x, goalY - spot.y)
  if (d > FREE_KICK_SHOT.range || ((goalY - spot.y) * dir) / d < FREE_KICK_SHOT.minFacing) return null
  const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK')
  const side = keeper && Math.abs(keeper.pos.x) > 0.15 ? -Math.sign(keeper.pos.x) : -Math.sign(spot.x) || 1
  return sub({ x: side * FREE_KICK_SHOT.postAim, y: goalY }, spot)
}
