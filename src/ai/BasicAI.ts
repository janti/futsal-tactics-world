/**
 * Team AI update (per tick). The behaviour lives in layers (see AI_DESIGN.md): team phases, ball
 * winner and cover defender per team, then each player's behaviour — restarts, goalkeeper, ball
 * carrier (utility-scored options) or off-ball (press, cover, support, runs). Decisions run at about
 * 10 Hz (difficulty-dependent), staggered by player; steering runs every tick. Everything is
 * re-exported here so callers and tests can import from one place.
 */
import { updatePressTriggers } from './team/pressing'
import type { SeededRandom } from '../core/random/SeededRandom'
import { dist, normalize } from '../core/math/vec2'
import type { MatchState, PlayerState, TeamId } from '../simulation/MatchState'
import { CONTROL, COURT, TOUCH } from '../simulation/SimulationConfig'
import { type AIActions, difficultyFor, kickoffAnchor } from './common'
import { steer, walkTo } from './movement'
import { pickBallWinner, updateDefensiveTransitions, pickHelper } from './team/defending'
import { interceptPoint, meetBall, passContested, receivePoint } from './passing'
import { carrierBehaviour } from './player/carrier'
import { goalkeeperBehaviour } from './player/goalkeeper'
import { offBallDecision } from './player/offBall'
import { restartBehaviour } from './restarts'
import { maybePoke } from './player/poke'
import { updateTeamPhases } from './team/phases'
import { updateRotations } from './team/rotations'
export * from './common'
export * from './movement'
export * from './team/defending'
export * from './team/attacking'
export * from './passing'
export * from './player/carrier'
export * from './player/goalkeeper'
export * from './player/offBall'
export * from './restarts'
export * from './team/phases'
export * from './team/pressing'
export * from './team/rotations'
export * from './team/roles'
export * from './spatial/PitchControl'

/** A carrier whose touch rolls at his own goal line within this far (m) of it turns it off to the side. */
const OWN_LINE_TURN = 6

export function updateAI(state: MatchState, actions: AIActions, rng: SeededRandom, dt: number): void {
  updateDefensiveTransitions(state)
  updateTeamPhases(state)
  updatePressTriggers(state)
  updateRotations(state, actions.emitEvent ? (e) => actions.emitEvent!(e) : undefined)
  const chasers: [number | null, number | null] = [pickBallWinner(state, 0), pickBallWinner(state, 1)]
  const helpers: [number | null, number | null] = [
    pickHelper(state, 0, chasers[0]),
    pickHelper(state, 1, chasers[1]),
  ]
  for (const p of state.players) {
    p.aiSetPieceTimer = Math.max(0, p.aiSetPieceTimer - dt)
    p.aiRunTimer = Math.max(0, p.aiRunTimer - dt)
    p.aiRunCooldown = Math.max(0, p.aiRunCooldown - dt)
    p.aiRecoverTimer = Math.max(0, p.aiRecoverTimer - dt)
    if (p.offCourt) continue // (waiting by the bench)
    // The goal celebration takes everybody of the team along, the controlled player too.
    if (state.phase === 'goal' && state.celebration?.team === p.team) {
      celebrate(state, p)
      continue
    }
    if (p.id === state.controlledId) continue
    p.aiDecisionTimer -= dt
    const decide = p.aiDecisionTimer <= 0
    if (decide) p.aiDecisionTimer += difficultyFor(state, p.team).decisionInterval
    p.faceTarget = null
    p.sole = false

    if (state.phase === 'halftime' || state.phase === 'fulltime') {
      p.aiState = 'break'
      p.moveIntent = { x: 0, y: 0 }
      continue
    }
    if (state.phase === 'goal') {
      // Back to the kick-off positions straight away (hurrying when far, e.g. from the other half).
      p.aiState = 'celebrate'
      const spot = kickoffAnchor(state, p)
      walkTo(p, spot, dist(p.pos, spot) > 6)
      // A keeper who has just conceded turns back to face the court (not the ball in his net).
      if (p.role === 'GK') p.faceTarget = { x: 0, y: 0 }
      continue
    }
    if (state.phase === 'restart') {
      p.aiState = 'restart'
      restartBehaviour(state, p, actions, rng, dt)
      // A keeper far from his goal (after a celebration) runs back.
      if (
        p.role === 'GK' &&
        state.restart?.type === 'kickoff' &&
        -p.pos.y * state.teams[p.team].attackDir < COURT.halfLength - 5
      ) {
        p.aiState = 'return'
        p.sprint = true
      }
      continue
    }
    if (p.role === 'GK') {
      goalkeeperBehaviour(state, p, actions, rng, dt, decide)
      continue
    }
    if (state.ball.ownerId === p.id) {
      // He strikes or passes the ball only at his feet, not while a touch is still running ahead of
      // him (the user, 2026-12-09: a shot went off with the ball metres away).
      // (Open play: at a restart he stands behind the ball on its spot.)
      const atFeet = state.drill || state.phase !== 'play' || dist(state.ball.pos, p.pos) <= CONTROL.kickReach
      carrierBehaviour(state, p, actions, rng, dt, decide && atFeet)
      // An opponent (the keeper too) close in front: no sprint, so his touches stay short (X1.2: a long
      // touch at a man is his ball).
      if (p.sprint && state.phase === 'play' && opponentInFront(state, p, TOUCH.aiCalm)) p.sprint = false
      // His touch is running ahead or off his line (X1.2, the ball is never steered): he goes to where it
      // is rolling; the touch there sends it on his way again.
      if (state.phase === 'play' && dist(state.ball.pos, p.pos) > CONTROL.kickReach) {
        const b = state.ball
        const to = { x: b.pos.x + b.vel.x * 0.2 - p.pos.x, y: b.pos.y + b.vel.y * 0.2 - p.pos.y }
        const m = Math.hypot(to.x, to.y)
        if (m > 0.01) p.moveIntent = { x: to.x / m, y: to.y / m }
        // (At full pace: a sprint touch is rolling faster than he jogs. Out here no touch is made, so it
        // does not lengthen the next one; at the ball his own choice of pace holds again.)
        p.sprint = true
        // Rolling at his own goal line and in reach of a turn touch: he plays it off to the side, away from
        // the goal, instead of running it over the line (the user's video, 2026-12-21).
        const dir = state.teams[p.team].attackDir
        const toLine = COURT.halfLength + b.pos.y * dir
        if (
          !state.drill &&
          toLine < OWN_LINE_TURN &&
          b.vel.y * dir < -1 &&
          dist(b.pos, p.pos) <= TOUCH.turnReach
        ) {
          p.moveIntent = normalize({ x: Math.sign(b.pos.x) || 1, y: dir * 0.4 })
          p.sprint = false
        }
      }
      continue
    }
    // At the opponents' carrier: stab the ball away now and then (the steering below goes on).
    maybePoke(state, p, actions, rng, decide)
    // Ball-winner role changes take effect immediately so two players never chase together.
    const isWinner = chasers[p.team] === p.id || helpers[p.team] === p.id
    const staleChase = (p.aiState === 'chase' || p.aiState === 'press') !== isWinner
    if (decide || staleChase || p.aiState === '' || p.aiState === 'carry')
      offBallDecision(state, p, chasers[p.team], helpers[p.team])
    steer(state, p)
    markedPassDuel(state, p)
    if (state.drill && state.possessionTeam !== null && p.team !== state.possessionTeam) drillDefender(p)
  }
}

/** To the gathering place, each to his own spot round it, then facing the middle of the group. */
function celebrate(state: MatchState, p: PlayerState): void {
  const c = state.celebration!
  const mates = state.players.filter((t) => t.team === p.team && !t.offCourt)
  const a = (mates.indexOf(p) / mates.length) * Math.PI * 2
  const at = { x: c.spot.x + Math.cos(a) * 1.1, y: c.spot.y + Math.sin(a) * 1.1 }
  p.aiState = 'celebrate'
  p.sole = false
  p.faceTarget = null
  walkTo(p, at, dist(p.pos, at) > 2)
  if (dist(p.pos, at) < 0.6) p.faceTarget = c.spot
}

/** The marker in a duel for a marked pass: steps in for it, or reacts too late (see MARKED_PASS). */
function markedPassDuel(state: MatchState, p: PlayerState): void {
  const duel = state.ball.duel
  if (!duel || duel.defenderId !== p.id || state.ball.mode !== 'free') return
  if (duel.receiverWins) {
    p.moveIntent = { x: p.moveIntent.x * 0.25, y: p.moveIntent.y * 0.25 }
    p.sprint = false
  } else walkTo(p, interceptPoint(state, p), true)
}

/**
 * Human-controlled player assistance: a pass coming to him is met automatically. Control switches to
 * the receiver the moment the ball is played, while the passer's direction key is usually still
 * held — without this he would run off along that key, away from the ball, and an opponent would
 * step in. He goes to meet it (sprinting when it is far) until he has it.
 */
export function assistControlledPlayer(state: MatchState, p: PlayerState): void {
  const ball = state.ball
  if (ball.mode !== 'free' || ball.isShot || state.phase !== 'play') return
  // (The keeper given to the player for a ball to him: brought out to it by the stick, else he meets it.)
  const idle = Math.hypot(p.moveIntent.x, p.moveIntent.y) < 0.1
  const toHim =
    ball.intendedReceiverId === p.id && (ball.z < 1.2 || ball.landing !== null) && (p.role !== 'GK' || idle)
  // A loose ball nobody of ours gets to sooner: he goes for it unless the player steers him himself.
  const loose =
    ball.intendedReceiverId === null &&
    ball.z < 1 &&
    ball.blockedTouchId !== p.id &&
    Math.hypot(p.moveIntent.x, p.moveIntent.y) < 0.1 &&
    p.role !== 'GK' &&
    quickestToBall(state, p.team)?.id === p.id
  // Our keeper, given to the human for a ball rolling to him (X1 branch): he goes for it too until the
  // player steers him.
  const keeper =
    p.role === 'GK' &&
    ball.intendedReceiverId === null &&
    ball.z < 1 &&
    Math.hypot(p.moveIntent.x, p.moveIntent.y) < 0.1
  if (!toHim && !loose && !keeper) return
  const meet = toHim ? receivePoint(state, p) : interceptPoint(state, p)
  // (Beating his marker to it, a man close by, or a ball not quite to him: at full speed.)
  const hurry =
    ball.duel?.receiverWins ||
    loose ||
    keeper ||
    missesHim(state, p) ||
    (toHim && passContested(state, p, meet))
  walkTo(p, meet, dist(meet, p.pos) > (hurry ? 0.6 : 2.5))
  p.faceTarget = ball.pos
}

/** The pass will not come to where he stands: it passes him by more than a step, or stops short. */
function missesHim(state: MatchState, p: PlayerState): boolean {
  const { pos, vel } = state.ball
  const s = Math.hypot(vel.x, vel.y)
  if (s < 3) return true
  const rel = { x: p.pos.x - pos.x, y: p.pos.y - pos.y }
  const along = (rel.x * vel.x + rel.y * vel.y) / s
  return along < 0 || Math.abs(rel.x * vel.y - rel.y * vel.x) / s > 0.8
}

/** The outfield player of `team` who gets to the free ball first (null: nobody in time). */
export function quickestToBall(
  state: MatchState,
  team: TeamId,
  skip: number | null = null,
): PlayerState | null {
  let best: PlayerState | null = null
  let bestT = Infinity
  for (const t of state.players) {
    if (t.team !== team || t.role === 'GK' || t.id === skip || t.offCourt) continue
    const time = meetBall(state, t).time
    if (time < bestT) {
      bestT = time
      best = t
    }
  }
  return best
}

/**
 * Lab drill defence (state.drill): the computer defender keeps his position and marking but jogs
 * (no sprint, three-quarter pace), so a practised pattern can be played through.
 */
function drillDefender(p: PlayerState): void {
  p.sprint = false
  p.moveIntent = { x: p.moveIntent.x * 0.75, y: p.moveIntent.y * 0.75 }
}

/** An opponent within `range` m and within 60° of where the carrier is going. */
function opponentInFront(state: MatchState, p: PlayerState, range: number): boolean {
  const m = Math.hypot(p.moveIntent.x, p.moveIntent.y)
  if (m < 0.2) return false
  for (const o of state.players) {
    if (o.team === p.team || o.offCourt) continue
    const dx = o.pos.x - p.pos.x
    const dy = o.pos.y - p.pos.y
    const d = Math.hypot(dx, dy)
    if (d < range && (dx * p.moveIntent.x + dy * p.moveIntent.y) / (d * m) > 0.5) return true
  }
  return false
}
