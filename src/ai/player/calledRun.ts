import { clamp } from '../../core/math/scalar'
import { dist, type Vec2 } from '../../core/math/vec2'
import { laneOpenness } from '../../physics/PassingPhysics'
import type { MatchState, PlayerState } from '../../simulation/MatchState'
import { COURT } from '../../simulation/SimulationConfig'
import { deepestOutfield } from '../common'
import { HUMAN_RUN } from '../team/attacking'

/**
 * The human's "make a run" call (the `run` button, `CallRun` command): the best-placed teammate
 * ahead of the human carrier runs in behind the defence, the way a run off the human's carrier goes
 * (`HUMAN_RUN`), for `time` seconds. A pass towards him goes into his stride (he is on a run).
 */
export const CALLED_RUN = {
  /** How long the run lasts (match seconds) unless the ball is lost first. */
  time: 3.5,
  /** Furthest teammate from the carrier who can be called (m). */
  maxDistance: 28,
  /** A runner already this close to goal (m) has nowhere to run to. */
  minToGoal: 6,
} as const

/** The run in behind for `p`: wide of the posts, all the way to `HUMAN_RUN.depth` from the end line. */
export function calledRunTarget(state: MatchState, p: PlayerState, carrier: PlayerState): Vec2 {
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  const toGoal = (goalY - p.pos.y) * dir
  const side = Math.abs(p.pos.x) > 1 ? Math.sign(p.pos.x) : Math.sign(p.pos.x - carrier.pos.x) || 1
  return {
    x: side * clamp(Math.abs(p.pos.x) + 1, 3.5, 7.5),
    y: goalY - dir * Math.max(HUMAN_RUN.depth, toGoal - HUMAN_RUN.length),
  }
}

/**
 * The teammate to call: not the keeper, the human, a sent-off or substituted man, nor the deepest
 * outfield player (he stays as the cover) — unless he is the only one; with a run that ends ahead of the
 * ball. Scored on the space at the end of the run, how open the ball to it is and how far forward it goes.
 */
export function pickCalledRunner(
  state: MatchState,
  carrier: PlayerState,
): { player: PlayerState; target: Vec2 } | null {
  const dir = state.teams[carrier.team].attackDir
  const goalY = dir * COURT.halfLength
  const mates = state.players.filter(
    (t) =>
      t.team === carrier.team &&
      t.id !== carrier.id &&
      t.role !== 'GK' &&
      !t.offCourt &&
      !t.sentOff &&
      t.id !== state.controlledId,
  )
  const deepest = mates.length > 1 ? deepestOutfield(state, carrier.team) : null
  let best: { player: PlayerState; target: Vec2 } | null = null
  let bestScore = -Infinity
  for (const t of mates) {
    if (t.id === deepest) continue
    if ((goalY - t.pos.y) * dir < CALLED_RUN.minToGoal) continue
    const d = dist(t.pos, carrier.pos)
    if (d > CALLED_RUN.maxDistance) continue
    const target = calledRunTarget(state, t, carrier)
    const ahead = (target.y - carrier.pos.y) * dir
    if (ahead < 2) continue
    let space = Infinity
    for (const o of state.players)
      if (o.team !== t.team && o.role !== 'GK' && !o.offCourt) space = Math.min(space, dist(o.pos, target))
    const lane = clamp(laneOpenness(state, t.team, carrier.pos, target), 0, 3)
    const score = Math.min(space, 6) * 0.5 + lane * 0.6 + Math.min(ahead, 16) * 0.08 - d * 0.04
    if (score > bestScore) {
      bestScore = score
      best = { player: t, target }
    }
  }
  return best
}

/** `p` is on a called run that still goes: in play, his team on the ball or the ball played to him. */
export function calledRunActive(state: MatchState, p: PlayerState): boolean {
  const c = state.calledRun
  if (!c || c.id !== p.id || state.time >= c.until || state.phase !== 'play') return false
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (owner) return owner.team === p.team && owner.id !== p.id
  return state.ball.intendedReceiverId === p.id || state.possessionTeam === p.team
}
