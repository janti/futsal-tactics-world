import { dist, type Vec2 } from '../../core/math/vec2'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import {
  CUSTOM_ROTATION_IDS,
  ROUTINE_MOVE_SPEED,
  type CustomRotation,
  type CustomRotationId,
  type RotationSpot,
} from '../../simulation/Tactics'
import { passInterceptable } from '../passing'
import { KIND_FAMILY, patternPicked } from './rotationLibrary'
import type { Plan } from './rotationPlanners'
import { justPassed } from './rotationPlanners'
import type { Rotation, RotationTeamState } from './rotationState'
import { attackDir, goalYOf, inCourt, outfield } from './rotationSupport'

/**
 * The player's own rotations (Tactical Lab, 7.10e3b): drawn, not planned. One starts when the pass it
 * is drawn for is played (from the man nearest the drawn passer to the man nearest the drawn receiver)
 * in the rotation zone; the drawing is mirrored to the receiver's side and moved up or down the court
 * with him. Each man runs his moves in turn (`target` the move he is on, `next` the ones after it);
 * the ball then goes on along the drawn passes, each once its man is on his last move and the lane is
 * open. The human player is never moved.
 */

/** The drawn passer must be about where the drawing has him (m, after the shift to the receiver). */
const PASSER_REACH = 7
/** The receiver across the court from where the drawing has him (m). */
const RECEIVER_REACH = 6
/** A move counts as run this close to it (m). */
export const CUSTOM_MOVE_REACHED = 1.4
/** The next drawn pass goes once its man is this close to his last spot (m). */
const PASS_READY = 2.5

/** The plans of the team's own rotations that the pass just played starts (picked, allowed ones). */
export function customRotationPlans(state: MatchState, team: TeamId, rt: RotationTeamState): Plan[] {
  const tac = state.teams[team].tactics
  const own = tac.customRotations?.[tac.formation]
  if (!own) return []
  if ((tac.priorities?.[KIND_FAMILY.custom] ?? 'normal') === 'off') return []
  if ((rt.familyReadyAt[KIND_FAMILY.custom] ?? 0) > state.time) return []
  const pass = justPassed(state, team)
  if (!pass || pass.passer.id === state.controlledId) return []
  const out: Plan[] = []
  for (const id of CUSTOM_ROTATION_IDS) {
    const rot = own[id]
    if (!rot || !patternPicked(tac, 'custom', id)) continue
    const plan = planCustom(state, team, id, rot, pass.passer, pass.receiver)
    if (plan) out.push(plan)
  }
  return out
}

function planCustom(
  state: MatchState,
  team: TeamId,
  id: CustomRotationId,
  rot: CustomRotation,
  passer: PlayerState,
  receiver: PlayerState,
): Plan | null {
  const men = outfield(state, team)
  if (men.length !== 4) return null
  const dir = attackDir(state, team)
  const goalY = goalYOf(state, team)
  const R = rot.slots[rot.trigger.to]!.start
  const P = rot.slots[rot.trigger.from]!.start
  const recv = { x: receiver.pos.x * dir, d: (goalY - receiver.pos.y) * dir }
  const shift = recv.d - R.d
  // The side: the one that puts the drawn passer and receiver nearest to where they are.
  let best: { m: 1 | -1; cost: number } | null = null
  for (const m of [1, -1] as const) {
    const cost = dist(world(state, team, P, m, shift), passer.pos) + Math.abs(m * R.x - recv.x)
    if (!best || cost < best.cost) best = { m, cost }
  }
  const m = best!.m
  const at = (s: RotationSpot) => world(state, team, s, m, shift)
  if (dist(at(P), passer.pos) > PASSER_REACH || Math.abs(m * R.x - recv.x) > RECEIVER_REACH) return null
  // The other two men to the other two slots, the cheaper way round.
  const others = men.filter((p) => p.id !== passer.id && p.id !== receiver.id)
  const rest = [0, 1, 2, 3].filter((k) => k !== rot.trigger.from && k !== rot.trigger.to)
  const slotOf: number[] = []
  slotOf[rot.trigger.from] = passer.id
  slotOf[rot.trigger.to] = receiver.id
  const straight =
    dist(others[0]!.pos, at(rot.slots[rest[0]!]!.start)) +
    dist(others[1]!.pos, at(rot.slots[rest[1]!]!.start))
  const crossed =
    dist(others[1]!.pos, at(rot.slots[rest[0]!]!.start)) +
    dist(others[0]!.pos, at(rot.slots[rest[1]!]!.start))
  slotOf[rest[0]!] = (straight <= crossed ? others[0] : others[1])!.id
  slotOf[rest[1]!] = (straight <= crossed ? others[1] : others[0])!.id

  const moves: Plan['moves'] = []
  let duration = 0
  rot.slots.forEach((s, k) => {
    const pid = slotOf[k]!
    if (!s.path.length || pid === state.controlledId) return
    const path = s.path.map(at)
    const p = state.players[pid]!
    let t = s.at
    let from = p.pos
    for (const q of path) {
      t += dist(from, q) / ROUTINE_MOVE_SPEED
      from = q
    }
    duration = Math.max(duration, t)
    moves.push({
      id: pid,
      job: pid === receiver.id ? 'carry' : 'run',
      target: path[0]!,
      next: path.slice(1),
      startAt: state.time + s.at,
    })
  })
  if (!moves.some((x) => x.job === 'run') && !rot.passes.length) return null
  return {
    kind: 'custom',
    carrierId: receiver.id,
    trigger: 'custom',
    moves,
    customId: id,
    passQueue: rot.passes.map((k) => slotOf[k]!),
    duration: Math.max(3, duration + 2.5),
  }
}

/** A drawn spot on the court for this team: mirrored (`m`), moved `shift` m from the goal attacked. */
function world(state: MatchState, team: TeamId, s: RotationSpot, m: 1 | -1, shift: number): Vec2 {
  const dir = attackDir(state, team)
  return inCourt({ x: m * s.x * dir, y: goalYOf(state, team) - dir * (s.d + shift) })
}

/**
 * An own rotation in progress: the men go on to their next move once at this one; the ball reaching the
 * next man of the passes moves the rotation on to him (the last one completes it). Returns how it ended
 * (null: it goes on).
 */
export function advanceCustom(
  state: MatchState,
  r: Rotation,
): { completed: boolean; reason: 'reachedRunner' | 'otherReceiver' } | null {
  for (const mv of r.moves)
    if (mv.next?.length && dist(state.players[mv.id]!.pos, mv.target) < CUSTOM_MOVE_REACHED) {
      mv.target = mv.next[0]!
      mv.next = mv.next.slice(1)
    }
  const owner = state.ball.ownerId
  if (owner === null || owner === r.carrierId) return null
  const queue = r.passQueue ?? []
  if (queue.length && owner === queue[0]) {
    r.carrierId = owner
    r.passQueue = queue.slice(1)
    return r.passQueue.length ? null : { completed: true, reason: 'reachedRunner' }
  }
  const mv = r.moves.find((x) => x.id === owner)
  return { completed: !queue.length && mv?.job === 'run', reason: mv ? 'reachedRunner' : 'otherReceiver' }
}

/** The carrier of an own rotation: the next man of its passes once he is on his last move, lane open. */
export function customRotationPassTarget(state: MatchState, p: PlayerState): PlayerState | null {
  const r = state.rotation[p.team]
  if (!r || r.kind !== 'custom' || r.carrierId !== p.id || state.ball.ownerId !== p.id) return null
  const next = r.passQueue?.[0]
  if (next === undefined) return null
  const t = state.players[next]!
  const mv = r.moves.find((x) => x.id === next)
  // (He gets it as he arrives at his last spot, not on the way.)
  if (
    mv &&
    ((mv.startAt ?? 0) > state.time || (mv.next?.length ?? 0) > 0 || dist(t.pos, mv.target) > PASS_READY)
  )
    return null
  if (passInterceptable(state, p.team, p.pos, t.pos)) return null
  return t
}

/** The carrier of an own rotation with a drawn pass still to come: he keeps the ball for it. */
export function customRotationHold(state: MatchState, p: PlayerState): boolean {
  const r = state.rotation[p.team]
  return !!r && r.kind === 'custom' && r.carrierId === p.id && (r.passQueue?.length ?? 0) > 0
}
