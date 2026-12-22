import { dist, type Vec2 } from '../../core/math/vec2'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import {
  CUSTOM_ROTATION_IDS,
  ROUTINE_MOVE_SPEED,
  SITUATION_IDS,
  type CustomRotation,
  type DrawnRotationId,
  type Formation,
  type RotationSpot,
  type SituationId,
  type TeamTactics,
} from '../../simulation/Tactics'
import { passInterceptable } from '../passing'
import {
  FORMATION_PATTERNS,
  KIND_FAMILY,
  patternPicked,
  type MovementKind,
  type OwnRotationPick,
  type PatternKind,
} from './rotationLibrary'
import type { Plan } from './rotationPlanners'
import { justPassed, planBaseEightWing } from './rotationPlanners'
import type { Rotation, RotationTeamState } from './rotationState'
import { attackDir, goalYOf, inCourt, outfield } from './rotationSupport'

/**
 * Drawn moves (Tactical Lab, 7.10e3b): the player's own rotations, his edited versions of the library's
 * rotations (played in their place) and his edited situations.
 *
 * A rotation starts when the pass it is drawn for is played (from the man nearest the drawn passer to the
 * man nearest the drawn receiver) in the rotation zone; the drawing is mirrored to the receiver's side
 * and moved up or down the court with him. A situation starts when the play looks like it
 * (`situationPlans`). Each man runs his moves in turn (`target` the move he is on, `next` the ones after
 * it, one with `after` only once that many of the drawn passes have been played); the ball goes on along
 * the drawn passes, each once its man is where he should be by then and the lane is open. The human
 * player is never moved.
 */

/** The drawn passer must be about where the drawing has him (m, after the shift to the receiver). */
const PASSER_REACH = 7
/** The receiver across the court from where the drawing has him (m). */
const RECEIVER_REACH = 6
/** A move counts as run this close to it (m). */
export const CUSTOM_MOVE_REACHED = 1.4
/** The next drawn pass goes once its man is this close to his last spot (m). */
const PASS_READY = 2.5
/** ... and this close when he gets it in front of goal, at the end of the passes (the back post). */
const POST_READY = { reach: 1.2, depth: 6 } as const
/**
 * A situation starts when the man on the ball is within `carrier` m of his drawn spot (after moving the
 * drawing up or down the court by at most `shift` m), the other men of the move within `men` m of
 * theirs, and as many opponents are between the ball and the goal as drawn (one more or fewer when more
 * than two are drawn). The same one again after `cooldown` s.
 */
export const SITUATION = { carrier: 3.5, men: 4.5, shift: 3, cooldown: 5 } as const

const isSituation = (id: string | undefined) => (SITUATION_IDS as readonly string[]).includes(id ?? '')
const isOwn = (id: DrawnRotationId): id is OwnRotationPick => id.startsWith('own')

/**
 * Library rotations every team plays as drawn (the player's own version, when he has one, instead).
 * Pohjakasi from the wing (the user, 2026-12-22), drawn from the left (either wing starts it, mirrored):
 * the left wing plays it to the fixo and goes up into the middle a few metres past the line; the fixo
 * plays it to the right wing and drops back to the left edge, the pivot goes out to the left edge too;
 * the right wing plays it into the left wing in the middle, he plays it out to the fixo, and the fixo
 * plays it straight up the line into the pivot and follows it up; the left wing jogs back to his place.
 * (With that lane shut the fixo holds it a moment, then plays on as usual.)
 */
export const BUILT_IN_ROTATIONS: Partial<Record<Formation, Partial<Record<PatternKind, CustomRotation>>>> = {
  '3-1': {
    baseEightWing: {
      name: '',
      slots: [
        {
          start: { x: 0, d: 27 },
          path: [
            { x: -7.2, d: 26, after: 1 },
            { x: -6.6, d: 16.5, after: 4 },
          ],
          at: 0,
        },
        {
          start: { x: -7, d: 25 },
          path: [
            { x: -0.5, d: 19.5 },
            { x: -7, d: 24.5, after: 4 },
          ],
          at: 0,
        },
        { start: { x: 7, d: 25 }, path: [], at: 0 },
        { start: { x: 0, d: 12 }, path: [{ x: -7, d: 12, after: 1 }], at: 0 },
      ],
      trigger: { from: 1, to: 0 },
      passes: [2, 1, 0, 3],
    },
  },
}

/** A built-in drawing starts only where its planner would start the rotation (the far wing free...). */
const BUILT_IN_WHEN: Partial<Record<PatternKind, (state: MatchState, team: TeamId) => Plan | null>> = {
  baseEightWing: planBaseEightWing,
}

/** The drawing a team plays for this library rotation: the player's version, else a built-in one. */
export function rotationDrawing(tac: TeamTactics, kind: PatternKind): CustomRotation | undefined {
  return tac.customRotations?.[tac.formation]?.[kind] ?? BUILT_IN_ROTATIONS[tac.formation]?.[kind]
}

/** This library rotation is played as drawn for the formation: its planner stands aside. */
export function editedKind(tac: TeamTactics, kind: MovementKind): boolean {
  return !!rotationDrawing(tac, kind as PatternKind)
}

/** The plans of the drawn rotations that the pass just played starts (picked, allowed ones). */
export function customRotationPlans(state: MatchState, team: TeamId, rt: RotationTeamState): Plan[] {
  const tac = state.teams[team].tactics
  const own = tac.customRotations?.[tac.formation]
  const pass = justPassed(state, team)
  if (!pass || pass.passer.id === state.controlledId) return []
  const out: Plan[] = []
  for (const id of [...CUSTOM_ROTATION_IDS, ...FORMATION_PATTERNS[tac.formation]]) {
    const rot = isOwn(id) ? own?.[id] : rotationDrawing(tac, id)
    if (!rot) continue
    const when = !isOwn(id) && !own?.[id] ? BUILT_IN_WHEN[id] : undefined
    if (when && !when(state, team)) continue
    // (An edited library rotation keeps the family setting and the pick of the original.)
    const family = KIND_FAMILY[isOwn(id) ? 'custom' : id]
    if ((tac.priorities?.[family] ?? 'normal') === 'off') continue
    if (isOwn(id) && (rt.familyReadyAt[family] ?? 0) > state.time) continue
    if (!(isOwn(id) ? patternPicked(tac, 'custom', id) : patternPicked(tac, id))) continue
    const plan = planCustom(state, team, id, rot, pass.passer, pass.receiver)
    if (plan) out.push(plan)
  }
  return out
}

function planCustom(
  state: MatchState,
  team: TeamId,
  id: DrawnRotationId,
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
  const plan = drawnPlan(state, id, rot, slotOf, at)
  if (!isOwn(id)) plan.countAs = id
  return plan.moves.some((x) => x.job === 'run') || rot.passes.length ? plan : null
}

/** The plan of a drawing with its slots given to players (`slotOf`: slot -> player id). */
function drawnPlan(
  state: MatchState,
  id: DrawnRotationId | SituationId,
  rot: CustomRotation,
  slotOf: readonly (number | undefined)[],
  at: (s: RotationSpot) => Vec2,
): Plan {
  const carrierId = slotOf[rot.trigger.to]!
  const moves: Plan['moves'] = []
  let duration = 0
  rot.slots.forEach((s, k) => {
    const pid = slotOf[k]
    if (pid === undefined || !s.path.length || pid === state.controlledId) return
    const path = s.path.map((q) => ({ ...at(q), ...(q.after ? { after: q.after } : {}) }))
    // (A first move that waits for a pass: until then he holds his start spot.)
    if (path[0]!.after) path.unshift(at(s.start))
    let t = s.at
    let from = state.players[pid]!.pos
    for (const q of path) {
      t += dist(from, q) / ROUTINE_MOVE_SPEED
      from = q
    }
    duration = Math.max(duration, t)
    moves.push({
      id: pid,
      job: pid === carrierId ? 'carry' : 'run',
      target: { x: path[0]!.x, y: path[0]!.y },
      next: path.slice(1),
      startAt: state.time + s.at,
    })
  })
  return {
    kind: 'custom',
    carrierId,
    trigger: 'custom',
    moves,
    customId: id,
    passQueue: rot.passes.map((k) => slotOf[k]!),
    duration: Math.max(3, duration + 2.5 + Math.max(0, rot.passes.length - 1) * PASS_TIME),
  }
}

/** Time allowed for each drawn pass after the first (s): getting free, the ball on its way. */
const PASS_TIME = 1.6

/**
 * Situations every team plays as drawn unless the player has his own version. 2 v 1: the carrier takes
 * the last defender with him, the other man goes wide of him and in at the back post for the ball across.
 * (Measured in the Lab situation, 30 attempts: 20 goals and 20 balls at the back post; before 13 and 11.)
 */
export const BUILT_IN_SITUATIONS: Partial<Record<SituationId, CustomRotation>> = {
  twoVOne: {
    name: '',
    slots: [
      { start: { x: -6, d: 30 }, path: [], at: 0, out: true },
      { start: { x: -3.5, d: 17 }, path: [{ x: -3.2, d: 8.5 }], at: 0 },
      {
        start: { x: 3.5, d: 17 },
        path: [
          { x: 4, d: 9 },
          { x: 1.7, d: 2.8 },
        ],
        at: 0,
      },
      { start: { x: 3, d: 30 }, path: [], at: 0, out: true },
    ],
    trigger: { from: 1, to: 1 },
    passes: [2],
    opponents: [{ x: 0, d: 10 }, null, null, null],
  },
}

/** The drawn situations the play looks like now (see SITUATION); at most one plan. */
export function situationPlans(state: MatchState, team: TeamId, rt: RotationTeamState): Plan[] {
  const tac = state.teams[team].tactics
  if ((tac.priorities?.[KIND_FAMILY.custom] ?? 'normal') === 'off') return []
  for (const id of SITUATION_IDS) {
    const drawn = tac.customRotations?.situations?.[id]
    const rot = drawn ?? BUILT_IN_SITUATIONS[id]
    if (!rot || (rt.situationReadyAt[id] ?? 0) > state.time) continue
    const plan = planSituation(state, team, id, rot)
    if (!plan) continue
    if (drawn) return [plan]
    // (Built in: not round a human receiver, he finds his own way; counted as the back-post move.)
    if (plan.passQueue!.includes(state.controlledId ?? -1)) continue
    // (Nor with a marker right on the carrier: that is a duel, for the overlap and the wall pass.)
    const carrier = state.players[plan.carrierId]!
    if (state.players.some((o) => o.team !== team && !o.offCourt && dist(o.pos, carrier.pos) < HELD_UP))
      continue
    if ((tac.priorities?.backPost ?? 'normal') === 'off') continue
    plan.countAs = 'backPost'
    return [plan]
  }
  return []
}

/** An opponent this close to the carrier holds him up (m). */
const HELD_UP = 3

export function planSituation(
  state: MatchState,
  team: TeamId,
  id: SituationId,
  rot: CustomRotation,
): Plan | null {
  const owner = state.ball.ownerId === null ? null : state.players[state.ball.ownerId]!
  if (!owner || owner.team !== team || owner.role === 'GK') return null
  const dir = attackDir(state, team)
  const goalY = goalYOf(state, team)
  const depth = (p: PlayerState) => (goalY - p.pos.y) * dir
  const ballSlot = rot.trigger.to
  const B = rot.slots[ballSlot]!.start
  const shift = Math.max(-SITUATION.shift, Math.min(SITUATION.shift, depth(owner) - B.d))
  // The numbers: as many opponents between the ball and the goal as drawn.
  const ahead = state.players.filter(
    (o) => o.team !== team && o.role !== 'GK' && !o.offCourt && depth(o) < depth(owner) + 0.5,
  ).length
  const drawn = (rot.opponents ?? []).filter((o) => o && o.d < B.d + 0.5).length
  if (rot.opponents && Math.abs(ahead - drawn) > (drawn > 2 ? 1 : 0)) return null
  // The men the move needs, each the nearest to his drawn spot, on the side that fits better.
  const needed = [0, 1, 2, 3].filter(
    (k) => k !== ballSlot && !rot.slots[k]!.out && (rot.slots[k]!.path.length > 0 || rot.passes.includes(k)),
  )
  if (!needed.length && !rot.slots[ballSlot]!.path.length) return null
  let best: { slotOf: number[]; m: 1 | -1; cost: number } | null = null
  for (const m of [1, -1] as const) {
    let cost = dist(world(state, team, B, m, shift), owner.pos)
    if (cost > SITUATION.carrier) continue
    const slotOf: number[] = []
    slotOf[ballSlot] = owner.id
    for (const k of needed) {
      const spot = world(state, team, rot.slots[k]!.start, m, shift)
      let man: PlayerState | null = null
      for (const p of outfield(state, team))
        if (!slotOf.includes(p.id) && (!man || dist(p.pos, spot) < dist(man.pos, spot))) man = p
      if (!man || dist(man.pos, spot) > SITUATION.men) {
        cost = Infinity
        break
      }
      cost += dist(man.pos, spot)
      slotOf[k] = man.id
    }
    if (cost < Infinity && (!best || cost < best.cost)) best = { slotOf, m, cost }
  }
  if (!best) return null
  const { slotOf, m } = best
  const plan = drawnPlan(state, id, rot, slotOf, (q) => world(state, team, q, m, shift))
  return plan.moves.length || plan.passQueue!.length ? plan : null
}

/** A drawn spot on the court for this team: mirrored (`m`), moved `shift` m from the goal attacked. */
function world(state: MatchState, team: TeamId, s: RotationSpot, m: 1 | -1, shift: number): Vec2 {
  const dir = attackDir(state, team)
  return inCourt({ x: m * s.x * dir, y: goalYOf(state, team) - dir * (s.d + shift) })
}

/** How many of the drawn passes have been played (one on its way to its man counts). */
function passesPlayed(state: MatchState, r: Rotation): number {
  const queue = r.passQueue ?? []
  const b = state.ball
  const onItsWay = queue.length > 0 && b.ownerId === null && b.intendedReceiverId === queue[0]
  return (r.passTotal ?? 0) - queue.length + (onItsWay ? 1 : 0)
}

/**
 * A drawn move in progress: the men go on to their next move once at this one (and once the pass it
 * waits for has been played); the ball reaching the next man of the passes moves it on to him. It is
 * complete when the last man has the ball, or when the moves drawn after that pass have been run.
 * Returns how it ended (null: it goes on).
 */
export function advanceCustom(
  state: MatchState,
  r: Rotation,
): { completed: boolean; reason: 'reachedRunner' | 'otherReceiver' } | null {
  const played = passesPlayed(state, r)
  const total = r.passTotal ?? 0
  const queue = r.passQueue ?? []
  const owner = state.ball.ownerId
  for (const mv of r.moves) {
    if (
      mv.next?.length &&
      (mv.next[0]!.after ?? 0) <= played &&
      dist(state.players[mv.id]!.pos, mv.target) < CUSTOM_MOVE_REACHED
    ) {
      mv.target = { x: mv.next[0]!.x, y: mv.next[0]!.y }
      mv.next = mv.next.slice(1)
    }
    // The man on the ball carries it along his moves; once he has played it on he is a runner again.
    if (total > 0)
      mv.job =
        mv.id === owner || (mv.id === r.carrierId && owner === null && played === total - queue.length)
          ? 'carry'
          : 'run'
  }
  if (owner === null) return null
  if (total > 0 && !queue.length) {
    // The last man has it: the moves drawn after that pass are still run.
    if (owner !== r.carrierId) return { completed: true, reason: 'reachedRunner' }
    const done = r.moves.every(
      (mv) => !mv.next?.length && dist(state.players[mv.id]!.pos, mv.target) < CUSTOM_MOVE_REACHED,
    )
    return done ? { completed: true, reason: 'reachedRunner' } : null
  }
  if (owner === r.carrierId) {
    // (A situation without passes: run as drawn, then he plays on.)
    const run = !total && isSituation(r.customId) && arrived(state, r, owner, 0, PASS_READY)
    return run ? { completed: true, reason: 'reachedRunner' } : null
  }
  if (queue.length && owner === queue[0]) {
    r.carrierId = owner
    r.passQueue = queue.slice(1)
    const more = r.passQueue.length > 0 || r.moves.some((mv) => mv.next?.some((q) => q.after === total))
    return more ? null : { completed: true, reason: 'reachedRunner' }
  }
  const mv = r.moves.find((x) => x.id === owner)
  return { completed: !queue.length && mv?.job === 'run', reason: mv ? 'reachedRunner' : 'otherReceiver' }
}

/** The carrier of a drawn move: the next man of its passes once he is where he gets it, lane open. */
export function customRotationPassTarget(state: MatchState, p: PlayerState): PlayerState | null {
  const r = state.rotation[p.team]
  if (!r || r.kind !== 'custom' || r.carrierId !== p.id || state.ball.ownerId !== p.id) return null
  const next = r.passQueue?.[0]
  if (next === undefined) return null
  const t = state.players[next]!
  const played = passesPlayed(state, r)
  // (He gets it as he arrives at the spot he has run to by then, not on the way; and the carrier has
  // run his own moves drawn before the pass.)
  // (A man tight on his back: it goes on at once, he does not turn with it.)
  if (
    !drawnMarkerBehind(state, p) &&
    (!arrived(state, r, next, played, readyReach(state, r, next)) ||
      !arrived(state, r, p.id, played, PASS_READY))
  )
    return null
  if (passInterceptable(state, p.team, p.pos, t.pos)) return null
  return t
}

/**
 * The carrier of a drawn move with a pass still to come and an opponent tight behind him (goal side,
 * within 2 m): he does not try to turn (the user, 2026-12-22: the man in the middle of pohjakasi from the
 * wing). Lab drill: the computer's defenders cannot take the ball, so not there.
 */
export function drawnMarkerBehind(state: MatchState, p: PlayerState): PlayerState | null {
  if (!customRotationHold(state, p)) return null
  const dir = attackDir(state, p.team)
  let best: PlayerState | null = null
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK' || o.offCourt) continue
    if (state.drill && o.id !== state.controlledId) continue
    if (dist(o.pos, p.pos) > 2 || (o.pos.y - p.pos.y) * dir < 0.2) continue
    if (!best || dist(o.pos, p.pos) < dist(best.pos, p.pos)) best = o
  }
  return best
}

/** How close to his spot the next man has to be before the ball goes to him. */
function readyReach(state: MatchState, r: Rotation, id: number): number {
  const mv = r.moves.find((x) => x.id === id)
  const p = state.players[id]!
  const depth = mv ? (goalYOf(state, p.team) - mv.target.y) * attackDir(state, p.team) : Infinity
  return r.passQueue!.length === 1 && depth < POST_READY.depth ? POST_READY.reach : PASS_READY
}

/** A man of the move has run the moves that do not wait for a later pass (within `reach` of the last). */
function arrived(state: MatchState, r: Rotation, id: number, played: number, reach: number): boolean {
  const mv = r.moves.find((x) => x.id === id)
  if (!mv) return true
  if ((mv.startAt ?? 0) > state.time) return false
  if (mv.next?.length && (mv.next[0]!.after ?? 0) <= played) return false
  return dist(state.players[id]!.pos, mv.target) <= reach
}

/** The carrier of a drawn move with a pass still to come: he keeps the ball for it. */
export function customRotationHold(state: MatchState, p: PlayerState): boolean {
  const r = state.rotation[p.team]
  return !!r && r.kind === 'custom' && r.carrierId === p.id && (r.passQueue?.length ?? 0) > 0
}

/** A drawn situation's next pass is still to come: its man (or the carrier) has not run his moves yet. */
export function customRotationComing(state: MatchState, p: PlayerState): boolean {
  const r = state.rotation[p.team]
  if (!r || !customRotationHold(state, p) || !isSituation(r.customId)) return false
  const played = passesPlayed(state, r)
  return (
    !arrived(state, r, r.passQueue![0]!, played, readyReach(state, r, r.passQueue![0]!)) ||
    !arrived(state, r, p.id, played, PASS_READY)
  )
}

/** The man on the ball in a drawn situation with his drawn way still to go. */
export function customRotationCarries(state: MatchState, p: PlayerState): boolean {
  const r = state.rotation[p.team]
  if (!r || r.carrierId !== p.id || !isSituation(r.customId)) return false
  const mv = r.moves.find((x) => x.id === p.id)
  return !!mv && (!!mv.next?.length || dist(p.pos, mv.target) > CUSTOM_MOVE_REACHED)
}

/** ... and he has run his moves drawn before it: he waits on the ball instead of running on at goal. */
export function customRotationWaits(state: MatchState, p: PlayerState): boolean {
  const r = state.rotation[p.team]
  if (!r || !customRotationHold(state, p) || !r.moves.some((x) => x.id === p.id)) return false
  return arrived(state, r, p.id, passesPlayed(state, r), CUSTOM_MOVE_REACHED)
}
