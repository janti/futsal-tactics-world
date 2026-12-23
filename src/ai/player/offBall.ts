import { DUTY_SHIFT, PRESSING, type Duty, type OutfieldRole } from '../../simulation/Tactics'
/** Off-ball decisions: press, chase, cover, support or attacking runs. */
import { clamp } from '../../core/math/scalar'
import { addScaled, closestOnSegment, dist, len, normalize, sub, type Vec2 } from '../../core/math/vec2'
import type { MatchState, PlayerState } from '../../simulation/MatchState'
import { COURT, HUMAN_DEFENCE, HUMAN_PRESS, humanSurfing } from '../../simulation/SimulationConfig'
import { estimateTimeToReach } from '../../physics/PlayerPhysics'
import { dynamicAnchor } from '../positioning/Formation'
import { attackingRole, defensiveRole, attackShape } from '../team/roles'
import { KEEPER_BALL_ALA_DROP, pressEngageDistance } from '../common'
import { pressTriggerActive } from '../team/pressing'
import {
  carrierBackToGoal,
  markingPosition,
  opponentPivot,
  twoVersusOne,
  twoVersusOneSpot,
  PIVOT_MARK,
  ON_HIS_BACK,
  onPivotsBack,
} from '../team/defending'
import {
  runInBehind,
  HUMAN_RUN,
  offerSpot,
  openRunSpot,
  runUnfinished,
  followUpTarget,
  backPostSpot,
  pivotAnchor,
  pivotSupportSpot,
  squareOptionSpot,
  supportPosition,
} from '../team/attacking'
import { interceptPoint, passInterceptable, passInterception, receivePoint } from '../passing'
import { isBreakaway, twoOnKeeperMate, twoOnKeeperSpot } from './carrier'
import { avoidReserved, moveStarted, rotationMove, freshWingSpot, restSpot } from '../team/rotations'
import { individualTarget } from './individual'
import { flyingShapeSpot } from '../team/flyingKeeper'
import { powerPlayPress, powerPlaySpot } from '../team/powerPlayDefence'
import { calledRunActive } from './calledRun'

/** How far (m) the man nearest to their keeper stays off him, by pressing height. */
const KEEPER_STAND_OFF = { low: 8, mid: 6, high: 4 } as const

export function offBallDecision(
  state: MatchState,
  p: PlayerState,
  winnerId: number | null,
  helperId: number | null,
): void {
  const ball = state.ball
  const dir = state.teams[p.team].attackDir
  const owner = ball.ownerId !== null ? state.players[ball.ownerId]! : null
  const twoV1 = twoVersusOne(state, p.team)
  if (twoV1 && twoV1.defender.id === p.id) {
    p.aiState = 'twoVone'
    p.aiTarget = twoVersusOneSpot(state, twoV1)
    return
  }
  // 4 v 5 against their flying keeper: the zone (powerPlayDefence.ts; a man driving at its middle is closed
  // by the block itself, the flying keeper too). A loose ball is still chased by the
  // ball winner, and a carrier close to our goal pressed as usual; everybody else holds his spot.
  const zone = owner?.team === p.team ? null : powerPlaySpot(state, p)
  // (A pass between them is not chased: the zone moves with it to the man it is for.)
  const recv = ball.intendedReceiverId !== null ? state.players[ball.intendedReceiverId]! : null
  const chase =
    winnerId === p.id &&
    ball.mode === 'free' &&
    (recv === null || recv.team === p.team || powerPlayPress(state, p.team, recv))
  if (zone && !chase) {
    const press =
      owner !== null && (winnerId === p.id || helperId === p.id) && powerPlayPress(state, p.team, owner, true)
    if (!press) {
      p.aiState = 'cover'
      p.aiMarkId = null
      p.aiTarget = zone
      return
    }
  }
  if (helperId === p.id && owner) {
    // Cover defender: the carrier got past the first defender (or nobody is goal-side of him) near
    // goal; the next defender steps across to close him down.
    p.aiState = 'press'
    const ownGoal = { x: 0, y: -dir * COURT.halfLength }
    p.aiTarget = addScaled(owner.pos, normalize(sub(ownGoal, owner.pos)), state.drill ? 2.2 : 0.9)
    const trig = state.pressTrigger[p.team]
    if (trig?.kind === 'touchline' && pressTriggerActive(state, p.team)) {
      // The trap by the touch line: the second man shuts the way (and the pass) along the line, the
      // first one the way inside — the line does the rest.
      const oppDir = state.teams[owner.team].attackDir
      p.aiTarget = { x: owner.pos.x - Math.sign(owner.pos.x) * 0.5, y: owner.pos.y + oppDir * 1.7 }
    }
    return
  }
  if (winnerId === p.id) {
    if (ball.mode === 'free') {
      p.aiState = 'chase'
      // A pass to him: meet it (stepping on towards it); a loose ball: the quickest point to win it.
      // (Close to a loose ball he goes onto it, aiming through it and a little ahead so that he does not
      // ease off beside or behind a rolling ball: the meeting point is 0.55 m off it, outside his reach.)
      // A pass to the man he is right behind (their pivot coming to meet it): he follows him in on his
      // back instead of waiting on the ball's line (the user, 2026-12-12: the pivot came off him and
      // turned in peace).
      const recv = ball.intendedReceiverId !== null ? state.players[ball.intendedReceiverId]! : null
      const ownGoal = { x: 0, y: -dir * COURT.halfLength }
      const onBack = recv !== null && onPivotsBack(state, p, recv)
      p.aiTarget = onBack
        ? addScaled(recv.pos, normalize(sub(ownGoal, recv.pos)), ON_HIS_BACK.follow)
        : ball.intendedReceiverId === p.id
          ? (tapInPoint(state, p) ?? receivePoint(state, p))
          : dist(p.pos, ball.pos) < 1.5 && ball.z < 0.3 && ball.vz <= 0 && len(ball.vel) < 5
            ? addScaled(addScaled(ball.pos, ball.vel, 0.25), normalize(sub(ball.pos, p.pos)), 1)
            : interceptPoint(state, p)
    } else if (owner && owner.role === 'GK') {
      // A keeper playing with his feet: he has four seconds. One man comes to a few metres off him, in
      // the middle of his way out, and waits; he goes for the ball only when it has got away from the
      // keeper's feet or the keeper is out of his half.
      const own = owner.pos.y * state.teams[owner.team].attackDir < 0
      const away = dist(ball.pos, owner.pos) > 0.9
      if (!own || away) {
        p.aiState = 'chase'
        p.aiTarget = { ...ball.pos }
      } else {
        const off = KEEPER_STAND_OFF[state.teams[p.team].tactics.pressing]
        const up = { x: 0, y: state.teams[owner.team].attackDir * COURT.halfLength }
        p.aiState = 'support'
        p.aiTarget = addScaled(owner.pos, normalize(sub(up, owner.pos)), off)
      }
    } else if (owner) {
      // Press goal-side of the carrier. Far from our goal the press is measured: stand off about 3 m,
      // on the inside, closing the way through the middle instead of diving in high up the court.
      p.aiState = 'press'
      const ownGoal = { x: 0, y: -dir * COURT.halfLength }
      const toGoal = normalize(sub(ownGoal, owner.pos))
      // The human carrier doing nothing: go for the ball. Turning his back in his attacking half: right
      // on his back, no room to turn (the user, 2026-12-08: he was left to surf and turn in peace).
      const human = humanPress(state, owner)
      // Goal-side of the human carrier and a little inside him: the middle shut (`HUMAN_DEFENCE`).
      const nearGoal = dist(owner.pos, ownGoal) < HUMAN_DEFENCE.nearFrom
      const humanSpot = (off: number) => {
        // Near our goal: tight in the line of the shot, to block it.
        if (nearGoal) return addScaled(owner.pos, toGoal, Math.min(off, HUMAN_DEFENCE.nearPress))
        const at = addScaled(owner.pos, toGoal, off)
        return {
          x: at.x - Math.sign(owner.pos.x) * Math.min(HUMAN_DEFENCE.inside, Math.abs(owner.pos.x)),
          y: at.y,
        }
      }
      if (human === 'still') {
        p.aiTarget = { ...ball.pos }
        return
      }
      if (human === 'surf') {
        // Surfing: contain him goal-side and inside, do not dive for the ball (he bit on the feint).
        p.aiTarget = humanSpot(HUMAN_DEFENCE.surfTight)
        return
      }
      if (human === 'back') {
        // On his back and round on the ball side, so the ball in front of him is in reach of a stab.
        const side = { x: -toGoal.y, y: toGoal.x }
        const k = (ball.pos.x - owner.pos.x) * side.x + (ball.pos.y - owner.pos.y) * side.y >= 0 ? 1 : -1
        p.aiTarget = addScaled(
          addScaled(owner.pos, toGoal, HUMAN_PRESS.backTight),
          side,
          k * HUMAN_PRESS.backRound,
        )
        return
      }
      if (
        defensiveRole(state, p) === 'PIVOT' &&
        carrierBackToGoal(state, owner) &&
        dist(owner.pos, ownGoal) >= PIVOT_MARK.followFrom
      ) {
        // Back-to-goal carrier: the pivot presses on the side he faces, closing the pass back. (Within
        // reach of our goal he stays on his back instead, below: goal-side, blocking the turn.)
        p.aiTarget = addScaled(owner.pos, { x: Math.cos(owner.facing), y: Math.sin(owner.facing) }, 1.1)
        return
      }
      if (owner.team === state.humanTeam && !state.drill) {
        p.aiTarget = humanSpot(
          dist(owner.pos, ownGoal) > pressEngageDistance(state, p.team) ? HUMAN_DEFENCE.standOff : 0.7,
        )
        return
      }
      if (dist(owner.pos, ownGoal) > pressEngageDistance(state, p.team)) {
        // A low block stands off further (it waits for the carrier to come to it).
        const height = state.teams[p.team].tactics.pressing
        const standOff = state.drill ? (height === 'low' ? 4.5 : 3) : PRESSING.standOff[height]
        const off = addScaled(owner.pos, toGoal, standOff)
        p.aiTarget = { x: off.x * 0.75, y: off.y }
        // Cover shadow: come at him from the side of their pivot, so the body blocks the pass into
        // the pivot (blended with the goal-side spot: the way to goal stays covered too).
        const pivot = opponentPivot(state, p.team, owner)
        if (pivot) {
          const shadow = addScaled(owner.pos, normalize(sub(pivot.pos, owner.pos)), standOff * 0.85)
          p.aiTarget = { x: (p.aiTarget.x + shadow.x * 4) / 5, y: (p.aiTarget.y + shadow.y * 4) / 5 }
        }
      } else p.aiTarget = addScaled(owner.pos, toGoal, state.drill ? 2 : 0.7) // (drill: stands off)
    }
    return
  }
  const inPossession = state.possessionTeam === p.team
  // Read an opponent's pass: step into its path if he can get there before the ball reaches the
  // receiver.
  // (Lab drill defence: passes are not cut out.)
  const cut = state.drill ? null : passInterception(state, p)
  if (cut) {
    p.aiState = 'intercept'
    p.aiTarget = cut
    return
  }
  // In attack the role comes from the dynamic assignment (players fill the shape from where they are).
  const role = inPossession ? attackingRole(state, p) : defensiveRole(state, p)
  const tactics = state.teams[p.team].tactics
  const shape = inPossession ? attackShape(state, p.team) : tactics.formation
  let anchor = dynamicAnchor(
    role,
    inPossession ? 'attack' : 'defend',
    dir,
    ball.pos,
    shape,
    tactics.customShape,
  )
  // The roaming pivot belongs to the 3-1 (in the 4-0 the "pivot" is one of the flat four).
  if (inPossession && role === 'PIVOT' && shape === '3-1') anchor = pivotAnchor(state, p, anchor)
  // Our keeper on the ball: the alas come deeper so the ball out to the wing is easy — the full drop
  // for a human keeper (he needs a fixed, easy target); the AI keeper picks the safe option himself.
  if (
    inPossession &&
    owner?.team === p.team &&
    owner.role === 'GK' &&
    (role === 'ALA_L' || role === 'ALA_R')
  ) {
    const drop = p.team === state.humanTeam ? KEEPER_BALL_ALA_DROP : KEEPER_BALL_ALA_DROP * 0.5
    anchor = { x: anchor.x, y: anchor.y - dir * drop }
  }
  // The position's duty from the Tactical editor (in attack): deeper or higher, fewer or more runs.
  const duty: Duty =
    inPossession && role !== 'GK' ? (tactics.instructions?.[role as OutfieldRole] ?? 'normal') : 'normal'
  if (duty !== 'normal') {
    const y = anchor.y + dir * DUTY_SHIFT[duty]
    anchor = { x: anchor.x, y: Math.max(-COURT.halfLength + 2, Math.min(COURT.halfLength - 2, y)) }
  }
  if (inPossession) {
    // The human called him into a run in behind: he goes on with it (nothing else takes him off it).
    if (calledRunActive(state, p)) {
      p.aiState = 'run'
      // An own set-piece routine's taker runs his moves exactly, the next once he is at this one.
      const c = state.calledRun!
      if (c.legs) {
        if (c.legs.length && dist(p.pos, p.aiRunTarget) < 1.2) {
          p.aiRunTarget = c.legs[0]!
          state.calledRun = { ...c, legs: c.legs.slice(1) }
        }
        p.aiTarget = p.aiRunTarget
        p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.2)
        return
      }
      p.aiTarget = openRunSpot(state, p, p.aiRunTarget)
      p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.2) // a ball into his stride near goal is struck first time
      return
    }
    // 5 v 4 with our flying keeper: everybody holds his spot of the 3-2 (flyingKeeper.ts).
    const fly = flyingShapeSpot(state, p)
    if (fly) {
      p.aiState = 'support'
      p.aiRunTimer = 0
      p.aiTarget = fly
      return
    }
    // The human pressing our carrier in our half: the nearest man comes to an open spot close to him,
    // away from the presser, for the easy ball out (the user, 2026-12-12).
    const outlet = pressOutlet(state, p)
    if (outlet) {
      p.aiState = 'support'
      p.aiRunTimer = 0
      p.aiTarget = outlet
      return
    }
    // The Tactical Lab trying a drawn rotation: everybody holds his drawn spot until its first pass.
    if (state.labOpening && owner?.id === state.labOpening.from) {
      p.aiState = 'support'
      p.aiTarget = { ...p.pos }
      return
    }
    // A move the player has drawn: his men run it as drawn, whatever else is on (below for the rest).
    const drawnMove = state.rotation[p.team]?.kind === 'custom' ? rotationMove(state, p) : null
    if (drawnMove?.job === 'run' && moveStarted(state, drawnMove) && duty !== 'stayBack') {
      // (His last move back towards his own goal, to his place at the end: jogged, not sprinted.)
      if (!drawnMove.next?.length && (p.pos.y - drawnMove.target.y) * dir > 2) {
        p.aiState = 'support'
        p.aiRunTimer = 0
        p.aiTarget = drawnMove.target
        return
      }
      p.aiState = 'run'
      p.aiTarget = drawnMove.target
      p.aiRunTarget = drawnMove.target
      p.aiRunTimer = Math.max(p.aiRunTimer, Math.min(2.5, state.rotation[p.team]!.until - state.time))
      p.aiRunCooldown = Math.max(p.aiRunCooldown, 5)
      // (The last man of the passes strikes a ball in front of goal first time.)
      const queue = state.rotation[p.team]!.passQueue ?? []
      const last = queue.length < 2 && (!queue.length || queue[0] === p.id)
      if (last && (drawnMove.target.y - dir * COURT.halfLength) * dir > -9)
        p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.3)
      return
    }
    // The pohjakasi leaves one man in the middle behind the attack.
    const rest = restSpot(state, p)
    if (rest) {
      p.aiState = 'support'
      p.aiRunTimer = 0
      p.aiTarget = rest
      return
    }
    // Attacking movement first: follow up our shot at the back post, keep running a run in behind,
    // start a new one into empty space, or take the back post when the ball is on a wing near goal.
    // Two on the keeper: the second man runs level, then to the back post for the tap-in.
    if (owner && owner.team === p.team && isBreakaway(state, owner, { x: 0, y: dir * COURT.halfLength })) {
      const mate = twoOnKeeperMate(state, owner)
      if (mate?.id === p.id) {
        p.aiState = 'run'
        p.aiTarget = twoOnKeeperSpot(state, owner, p)
        p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.5)
        return
      }
    }
    const follow = duty === 'stayBack' ? null : followUpTarget(state, p)
    if (follow) {
      p.aiState = 'run'
      p.aiTarget = follow
      p.aiSetPieceTimer = 1.5 // a rebound or loose ball he gets is struck at once (tap-in)
      return
    }
    // The ball has gone into the pivot: up the court to get it from him.
    const toPivot = state.rotationTeam[p.team].pivotRuns
    if (toPivot?.ids.includes(p.id) && p.aiRunTimer > 0 && duty !== 'stayBack') {
      p.aiState = 'run'
      p.aiTarget = openRunSpot(state, p, p.aiRunTarget)
      p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.2) // struck first time from a good spot
      return
    }
    // The wing the ball has not been on yet: he holds the width there.
    const wide = freshWingSpot(state, p)
    if (wide) {
      p.aiState = 'support'
      p.aiTarget = wide
      return
    }
    // Part of a rotation: his job in it (run into space, cover behind, come short, take a post).
    // (A man told to stay back leaves a run or a post of a move to the others: he keeps his spot.)
    const rm = rotationMove(state, p)
    const move = duty === 'stayBack' && (rm?.job === 'run' || rm?.job === 'post') ? null : rm
    const rot = state.rotation[p.team]
    // A staggered run waits for its moment in the support spot (the other runner goes first).
    if (move && rot && moveStarted(state, move)) {
      // A runner goes via his first point (e.g. up the middle) before heading for the target.
      p.aiTarget = move.via && !move.viaDone ? move.via : move.target
      if (move.job === 'run' || move.job === 'post') {
        p.aiState = 'run'
        // (Landing point and far post are fixed; any other run ends in the open.)
        if (
          move.job === 'run' &&
          rot.kind !== 'wingLift' &&
          rot.kind !== 'custom' &&
          (!move.via || move.viaDone)
        )
          p.aiTarget = openRunSpot(state, p, move.target)
        // A runner the carrier can find (runnerOption); he finishes a ball in front of goal first time.
        p.aiRunTarget = move.target
        p.aiRunTimer = Math.max(p.aiRunTimer, Math.min(2.5, rot.until - state.time))
        p.aiRunCooldown = Math.max(p.aiRunCooldown, 5)
        if (move.job === 'post' || (move.target.y - dir * COURT.halfLength) * dir > -9)
          p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.3)
      } else p.aiState = 'support'
      return
    }
    if (
      owner &&
      owner.team === p.team &&
      duty !== 'stayBack' &&
      (p.aiRunTimer > 0 || runUnfinished(state, p))
    ) {
      p.aiState = 'run'
      p.aiTarget = openRunSpot(state, p, p.aiRunTarget)
      return
    }
    // Our deepest player on the ball turning to one side: the ala there drops level for a square pass.
    const square = squareOptionSpot(state, p)
    if (square) {
      p.aiState = 'support'
      p.aiTarget = square
      return
    }
    // Our pivot has it up the court: help him (lay-off spot, far post).
    const help = duty === 'stayBack' ? null : pivotSupportSpot(state, p)
    if (help) {
      p.aiState = 'run'
      p.aiTarget = openRunSpot(state, p, help.spot)
      p.aiSetPieceTimer = 1.2 // a ball laid back or loose at the far post is struck first time
      // The deep run down the wing carries on even once he is past the pivot.
      if (help.kind === 'deep') {
        p.aiRunTarget = help.spot
        p.aiRunTimer = state.ball.ownerId === state.controlledId ? HUMAN_RUN.timer : 2.2
        p.aiRunCooldown = 7
      }
      return
    }
    const behind = duty === 'stayBack' ? null : runInBehind(state, p, duty === 'getForward')
    if (behind) {
      p.aiState = 'run'
      p.aiRunTarget = behind
      p.aiRunTimer = state.ball.ownerId === state.controlledId ? HUMAN_RUN.timer : 2.4
      p.aiRunCooldown = duty === 'getForward' ? 5 : 9
      p.aiTarget = behind
      return
    }
    const backPost = duty === 'stayBack' ? null : backPostSpot(state, p)
    if (backPost) {
      // Attack the back post (sprinting) and strike a ball across first time.
      p.aiState = 'run'
      p.aiTarget = backPost
      p.aiSetPieceTimer = Math.max(p.aiSetPieceTimer, 1.3)
      return
    }
    // Nobody to play it to but back: he shows for it.
    const offer = offerSpot(state, p)
    if (offer) {
      p.aiState = 'support'
      p.aiTarget = spreadOut(state, p, avoidReserved(state, p, offer))
      return
    }
    p.aiState = 'support'
    const spot = supportPosition(state, p, anchor)
    // Individual movement (V-cut, between the lines) from the support spot; never into a space a
    // teammate's run has reserved.
    p.aiTarget = spreadOut(state, p, avoidReserved(state, p, individualTarget(state, p, spot) ?? spot))
  } else {
    p.aiState = 'cover'
    p.aiTarget = markingPosition(state, p, [winnerId, helperId])
  }
}

/**
 * The human carrier: standing still for a while, surfing on the sole or sprinting across (no special
 * spot: the jockey in movement.ts), or with his back turned in his
 * attacking half.
 */
export type HumanPress = 'still' | 'surf' | 'sprint' | 'back'

export function humanPress(state: MatchState, owner: PlayerState): HumanPress | null {
  if (state.drill || owner.id !== state.controlledId || owner.role === 'GK') return null
  if (state.carrierStill.id === owner.id && state.carrierStill.t > HUMAN_PRESS.stillAfter) return 'still'
  const surf = humanSurfing(state, owner)
  if (surf === 'sole') return 'surf'
  if (surf === 'sprint') return 'sprint'
  const oppDir = state.teams[owner.team].attackDir
  if (owner.pos.y * oppDir > 0 && carrierBackToGoal(state, owner)) return 'back'
  return null
}

/**
 * The human pressing our carrier (within `pressFrom` m) in our half (up to `upTo` m past the half-way
 * line): the carrier's nearest teammate goes to a spot `radius` m from him whose lane stays `clear` m
 * from the presser, with `free` m to the nearest other opponent; never towards the presser; a spot
 * further up scores `forward` a metre more.
 */
export const OUTLET = { pressFrom: 2.5, upTo: 4, radius: 7, clear: 2.2, free: 2.5, forward: 0.25 } as const

function pressOutlet(state: MatchState, p: PlayerState): Vec2 | null {
  if (state.drill || state.phase !== 'play' || state.controlledId === null) return null
  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId]! : null
  if (!owner || owner.team !== p.team || owner.role === 'GK' || owner.id === p.id || p.role === 'GK')
    return null
  const human = state.players[state.controlledId]!
  if (human.team === p.team || dist(human.pos, owner.pos) > OUTLET.pressFrom) return null
  const dir = state.teams[p.team].attackDir
  if (owner.pos.y * dir > OUTLET.upTo) return null
  let helper: PlayerState | null = null
  for (const q of state.players)
    if (q.team === p.team && q.role !== 'GK' && q.id !== owner.id && !q.offCourt)
      if (!helper || dist(q.pos, owner.pos) < dist(helper.pos, owner.pos)) helper = q
  if (helper?.id !== p.id) return null
  const toHuman = normalize(sub(human.pos, owner.pos))
  let best: Vec2 | null = null
  let bestScore = -Infinity
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6
    const u = { x: Math.cos(a), y: Math.sin(a) }
    if (u.x * toHuman.x + u.y * toHuman.y > 0.3) continue
    const c = addScaled(owner.pos, u, OUTLET.radius)
    if (Math.abs(c.x) > COURT.halfWidth - 0.8 || Math.abs(c.y) > COURT.halfLength - 1.5) continue
    const seg = closestOnSegment(human.pos, owner.pos, c).point
    const clear = dist(seg, human.pos)
    if (clear < OUTLET.clear) continue
    let free = Infinity
    for (const o of state.players)
      if (o.team !== p.team && o.id !== human.id) free = Math.min(free, dist(o.pos, c))
    if (free < OUTLET.free) continue
    const up = (c.y - owner.pos.y) * dir
    const score = Math.min(clear, 4) + Math.min(free, 5) + up * OUTLET.forward - dist(p.pos, c) * 0.1
    if (score > bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}

/**
 * Support spots use the whole court (the user, 2026-12-07: the players bunched): a wide man holds the
 * width near the touchline, and nobody stands within `SPREAD.min` m of a teammate (or his target).
 */
export const SPREAD = { min: 4.5, wideFrom: 3, wideX: COURT.halfWidth - 1.6 } as const

function spreadOut(state: MatchState, p: PlayerState, target: Vec2): Vec2 {
  if (state.drill) return target
  let t = { ...target }
  if (Math.abs(t.x) > SPREAD.wideFrom) t.x = Math.sign(t.x) * Math.max(Math.abs(t.x), SPREAD.wideX)
  for (let pass = 0; pass < 2; pass++)
    for (const q of state.players) {
      if (q.team !== p.team || q.id === p.id || q.role === 'GK' || q.offCourt) continue
      // (The ball carrier where he is, the others where they are going.)
      const at = q.id === state.ball.ownerId ? q.pos : q.aiTarget
      const d = dist(t, at)
      if (d >= SPREAD.min) continue
      const away = d > 1e-3 ? normalize(sub(t, at)) : { x: Math.sign(p.pos.x - at.x) || 1, y: 0 }
      t = addScaled(t, away, SPREAD.min - d)
    }
  return {
    x: clamp(t.x, -COURT.halfWidth + 0.8, COURT.halfWidth - 0.8),
    y: clamp(t.y, -COURT.halfLength + 1, COURT.halfLength - 1),
  }
}

/**
 * A ball across to a man in front of goal by a post: he waits for it there and taps it in (the point
 * of the ball's line nearest to him) instead of coming to meet it away from the empty net — unless an
 * opponent could cut it out on the way. Null when it is not such a ball.
 */
export function tapInPoint(state: MatchState, p: PlayerState): Vec2 | null {
  const b = state.ball
  if (b.isShot || b.lastTouchTeam !== p.team || b.landing !== null) return null
  const goalY = state.teams[p.team].attackDir * COURT.halfLength
  // Where he is, or (still arriving) where his run in front of goal ends.
  const run = p.aiRunTarget
  const arriving = p.aiRunTimer > 0 && Math.abs(goalY - run.y) < 4 && dist(run, p.pos) < 6
  const spot = arriving ? run : p.pos
  const speed = Math.hypot(b.vel.x, b.vel.y)
  if (Math.abs(goalY - spot.y) > 4 || Math.abs(spot.x) > 4 || speed < 2) return null
  const line = normalize(b.vel)
  const along = (spot.x - b.pos.x) * line.x + (spot.y - b.pos.y) * line.y
  if (along <= 0) return null
  const point = addScaled(b.pos, line, along)
  if (dist(point, spot) > 1.8 || Math.abs(point.y) > COURT.halfLength - 0.4) return null
  // He has to be there with the ball.
  if (dist(point, p.pos) > 1 && estimateTimeToReach(p, point) > along / speed + 0.1) return null
  return passInterceptable(state, p.team, b.pos, point, 0.12, (o) => o.role === 'GK') ? null : point
}
