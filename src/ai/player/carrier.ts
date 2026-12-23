/** The ball carrier: dribbling, shooting, passing decisions, 1 v 1 challenges, breakaways. */
import {
  customRotationCarries,
  drawnMarkerBehind,
  customRotationComing,
  customRotationHold,
  customRotationPassTarget,
  customRotationWaits,
} from '../team/customRotations'
import { flyingAttack, PP_CIRCULATION, powerPlayCirculation } from '../team/flyingKeeper'
import { attackShape } from '../team/roles'
import { attr, clamp } from '../../core/math/scalar'
import type { SeededRandom } from '../../core/random/SeededRandom'
import { addScaled, closestOnSegment, dist, normalize, sub, type Vec2 } from '../../core/math/vec2'
import { keeperRetouchBanned, laneOpenness, pressureOn } from '../../physics/PassingPhysics'
import { estimateTimeToReach } from '../../physics/PlayerPhysics'
import type { MatchState, PlayerState, TeamId } from '../../simulation/MatchState'
import { CONTROL, COURT, POST_X, SHOOTING, TWO_ON_KEEPER } from '../../simulation/SimulationConfig'
import { screenFactor } from '../../simulation/MatchSimulation'
import { type AIActions, spaceAhead, shootingLane, isLastMan, deepestOutfield } from '../common'
import { runnerOption } from '../team/attacking'
import { coveredBaseRunner, facingUp, manOnBack, pivotNotYet } from '../team/rotationSupport'
import { WING_LIFT } from '../team/rotationPlanners'
import {
  acrossFirst,
  exitPending,
  backPostPending,
  isPattern,
  rotationRunPending,
  drillRunner,
  isolationDefender,
  pisadaOption,
  rotationMove,
  rotationPassTarget,
  startPisada,
  startWallPass,
  switchPlayTarget,
  thirdManLinkTarget,
  thirdManRunner,
  wallPassOption,
  wallPassRunner,
  wingLiftOption,
  wingLiftPending,
} from '../team/rotations'
import {
  progressivePass,
  forwardChance,
  safePassOption,
  bestPassOption,
  passInterceptable,
  passIntoMan,
  pivotPass,
  PIVOT_PASS_ARRIVAL,
  MIN_PASS,
  PIVOT_PASS_LANE,
} from '../passing'

export function carrierBehaviour(
  state: MatchState,
  p: PlayerState,
  actions: AIActions,
  rng: SeededRandom,
  dt: number,
  decide: boolean,
): void {
  const dir = state.teams[p.team].attackDir
  const goal = { x: 0, y: dir * COURT.halfLength }
  p.aiHoldTimer += dt
  p.aiState = 'carry'

  // First-time strike (set-piece routine, lay-off, ball at the back post): only with a clear sight of
  // goal from a scoring range — a first-time shot into a defender's legs is a wasted chance. Close in
  // it is placed low into the corner.
  const firstTimeDist = dist(p.pos, goal)
  // (Lab drill: a runner through on goal takes it in close first, like any breakaway.)
  const drillThrough = state.drill && (firstTimeDist > 6.5 || Math.abs(p.pos.x) > 3.5)
  const firstLane = p.aiSetPieceTimer > 0 ? shootingLane(state, p, goal.y) : 0
  const through = p.aiSetPieceTimer > 0 && isBreakaway(state, p, goal)
  // (Through on goal he strikes it first time only close in, else he takes it in.)
  const firstRange = through ? SHOOTING.firstTimeThrough : SHOOTING.firstTime
  // (From 9.5-12 m only quite free, as a set-piece shooter is, and not through on goal: then he takes
  // it in. The user, 2026-12-09: too many shots from 10-11 m, even one on one.)
  const firstFree =
    firstLane > SHOOTING.firstTimeFreeLane &&
    firstTimeDist >= SHOOTING.firstTime &&
    !through &&
    state.players.every(
      (o) =>
        o.team === p.team || o.role === 'GK' || o.offCourt || dist(o.pos, p.pos) > SHOOTING.firstTimeFreeGap,
    )
  // (5 v 4: no first-time strike from range before the ball has been round all five, PP_CIRCULATION.)
  const ppCirc = powerPlayCirculation(state, p)
  const ppHold = ppCirc !== null && !ppCirc.done && firstTimeDist >= PP_CIRCULATION.close
  if (
    decide &&
    !drillThrough &&
    !ppHold &&
    p.aiSetPieceTimer > 0 &&
    (firstTimeDist < firstRange || (firstFree && firstTimeDist < SHOOTING.firstTimeFreeMax)) &&
    firstLane > 0.5
  ) {
    const angleOk = Math.abs(p.pos.x) < Math.abs(p.pos.y - goal.y) * 1.6 + 1
    if (angleOk) {
      p.aiSetPieceTimer = 0
      p.aiDecision = 'setPiece'
      // A tap-in (back post, square ball) goes into the side the keeper is not covering.
      const aim = firstTimeDist < 6 ? { x: 0, y: dir } : sub(goal, p.pos)
      // (From range struck firmly, 0.6, was 0.5: a softer ball was simply held, the user 2026-12-12.)
      actions.shoot(p, aim, firstTimeDist < 8.5 ? 0.3 : 0.6)
      return
    }
  }

  // The wall of a 1-2: the ball goes straight back into the runner's path (first time). If the way
  // back has been shut he keeps it (the rotation then runs out).
  const wall = wallPassRunner(state, p)
  // Not blindly: only once the runner is past the man he went round (else the ball goes into him).
  if (wall && p.aiHoldTimer < 0.6 && runnerPastDefender(state, p, wall.runner)) {
    const lead = {
      x: wall.runner.pos.x * 0.4 + wall.target.x * 0.6,
      y: wall.runner.pos.y * 0.4 + wall.target.y * 0.6,
    }
    if (!passInterceptable(state, p.team, p.pos, lead)) {
      p.aiDecision = 'wallReturn'
      actions.pass(p, sub(lead, p.pos), true, wall.runner)
      return
    }
  }

  // The link of a third-man combination: the runner who started before the ball came is played in
  // first time. With the way shut he keeps it (the move then runs out).
  const third = thirdManRunner(state, p)
  if (third && p.aiHoldTimer < 0.6) {
    const lead = {
      x: third.runner.pos.x * 0.35 + third.target.x * 0.65,
      y: third.runner.pos.y * 0.35 + third.target.y * 0.65,
    }
    if (!passInterceptable(state, p.team, p.pos, lead) && !passIntoMan(state, p.team, p.pos, lead, 0.6)) {
      p.aiDecision = 'thirdManPass'
      actions.pass(p, sub(lead, p.pos), true, third.runner)
      return
    }
  }

  // Pohjakasi from the wing: the middle man switches the ball to the far wing at once. If that pass is
  // not on he keeps it and carries on as the middle man.
  const myMove = rotationMove(state, p)
  // (With the ball at his feet: not while a touch is still running ahead of him, see BasicAI.)
  if (
    myMove?.job === 'switch' &&
    myMove.passTo !== undefined &&
    p.aiHoldTimer > 0.1 &&
    (state.drill || dist(state.ball.pos, p.pos) <= CONTROL.kickReach)
  ) {
    const to = state.players[myMove.passTo]!
    // Only a short, safe switch to a free man (a long ball across the court is easy to read).
    const freeTo = state.players.every((o) => o.team === p.team || o.role === 'GK' || dist(o.pos, to.pos) > 3)
    if (
      dist(to.pos, p.pos) < 13 &&
      freeTo &&
      laneOpenness(state, p.team, p.pos, to.pos) > 1.2 &&
      !passInterceptable(state, p.team, p.pos, to.pos)
    ) {
      p.aiDecision = 'rotationSwitch'
      actions.pass(p, sub(to.pos, p.pos), false, to)
      return
    }
    myMove.job = 'carry'
    myMove.target = { ...p.pos }
  }

  // Dribble towards goal, veering away from the nearest opponent.
  let nearest: PlayerState | null = null
  let nd = Infinity
  for (const o of state.players) {
    if (o.team === p.team) continue
    const d = dist(o.pos, p.pos)
    if (d < nd) {
      nd = d
      nearest = o
    }
  }
  // Through on goal: no outfield defender between the carrier and the goal. Take the ball in close
  // and finish past the keeper instead of shooting from distance or passing.
  // (Lab drill: the back-post move, its man on the way and the way across open, comes first — a moment
  // only, see backPostPending. In a match he always goes through and finishes.)
  const crossOn =
    state.drill &&
    (backPostPending(state, p) || (state.rotation[p.team]?.kind === 'backPost' && backPostOption(state, p)))
  // The rotation takes the ball to both wings before it looks for depth (see acrossFirst).
  const across = acrossFirst(state, p)
  // (A drawn move with its pass still to come goes on as drawn; pressed hard he is free again.)
  const drawn =
    (customRotationHold(state, p) || customRotationCarries(state, p)) &&
    (state.drill || pressureOn(state, p) < 0.6)
  // (Two on the keeper as drawn: the 2 v 0 play picks the moment of the drawn ball across.)
  const drawnMate = drawn ? state.rotation[p.team]?.passQueue?.[0] : undefined
  const onKeeper = !drawn || (drawnMate !== undefined && twoOnKeeperMate(state, p)?.id === drawnMate)
  // (5 v 4 with the circulation not done: no breakaway finish from range either, PP_CIRCULATION.)
  if (!crossOn && onKeeper && !ppHold && !(across && state.drill) && isBreakaway(state, p, goal)) {
    const mate = twoOnKeeperMate(state, p)
    if (mate) twoOnKeeperBehaviour(state, p, mate, goal, actions, decide)
    else breakawayBehaviour(state, p, goal, actions, rng, decide)
    return
  }
  p.aiBreakawayCorner = 0
  if (p.aiDecision === 'roundKeeper' || p.aiDecision === 'dragKeeper') p.aiDecision = ''

  // A challenge decided but not begun is dropped once he no longer faces up (he turned meanwhile).
  if (p.aiChallengeTimer > 0 && p.aiState !== 'challenge' && facingUp(state, p) < 0.35)
    p.aiChallengeTimer = -1
  // 1v1 dribble challenge in progress: burst past the defender on the chosen side.
  if (p.aiChallengeTimer > 0) {
    p.aiChallengeTimer -= dt
    if (challengeBehaviour(state, p, nearest)) {
      // (Lab drill: no snap shot from the angle — he goes on and finishes like a breakaway.)
      if (decide && !state.drill && !ppHold && p.aiHoldTimer > 0.25) {
        const toGoalNow = dist(p.pos, goal)
        // (Within 8 m, was 9, and firmer from 7.5 m: a soft ball from 8-9 m after a dribble was simply
        // gathered by the keeper, the user 2026-12-12.)
        if (toGoalNow < SHOOTING.challengeShot && shootingLane(state, p, goal.y) > 0.3) {
          p.aiDecision = 'challengeShot'
          actions.shoot(p, sub(goal, p.pos), toGoalNow < 7.5 ? 0.3 : 0.55)
          p.aiChallengeTimer = 0
        }
      }
      return
    }
    p.aiChallengeTimer = -1
  }

  // A man on his back while he faces his own goal: he does not turn with the ball (see manOnBack).
  // (... nor with one tight behind him while a drawn pass is to come.)
  const onBack = manOnBack(state, p) ?? (drawn ? drawnMarkerBehind(state, p) : null)
  // In a rotation the receiver carries the ball inside, into the middle the runner has left.
  let heading =
    myMove?.job === 'carry' && dist(p.pos, myMove.target) > 0.8
      ? normalize(sub(myMove.target, p.pos))
      : across && state.drill && Math.abs(p.pos.x) > 1.5
        ? { x: -Math.sign(p.pos.x), y: 0 } // into the middle, for the pass to the other wing
        : normalize(sub(goal, p.pos))
  // An opponent in front of him closing in (the human player above all, who closes down fast): do not
  // dribble into him. Further out the carry bends away round him; close in he shields the ball.
  const toNearest = nearest ? normalize(sub(nearest.pos, p.pos)) : { x: 0, y: 0 }
  const inFront = nearest !== null && toNearest.x * heading.x + toNearest.y * heading.y > 0.2
  const humanNear = nearest !== null && nearest.id === state.controlledId
  const shieldAt = humanNear ? 2.3 : 1.6
  const threat = nearest !== null && nearest.role !== 'GK' && inFront && nd < shieldAt
  if (nearest && nd < 3) {
    const away = normalize(sub(p.pos, nearest.pos))
    // Round him on the side away from him (sideways), not straight back.
    const side = heading.x * toNearest.y - heading.y * toNearest.x > 0 ? 1 : -1
    const round = { x: -heading.y * side, y: heading.x * side }
    const k = (3 - nd) / 2
    heading = normalize({
      x: heading.x + away.x * k + (inFront ? round.x * k : 0),
      y: heading.y + away.y * k + (inFront ? round.y * k : 0),
    })
  }
  // On a wing with the line empty in front of him he carries it up the line first (the user,
  // 2026-12-07: the wing open, yet the ball went straight back).
  const upLine = { x: 0, y: state.teams[p.team].attackDir }
  if (
    !state.drill &&
    !onBack &&
    Math.abs(p.pos.x) > 4 &&
    dist(p.pos, goal) > 10 &&
    myMove?.job !== 'carry' &&
    spaceAhead(state, p, upLine, 5)
  )
    heading = normalize({ x: upLine.x * 0.75 + heading.x * 0.25, y: upLine.y * 0.75 + heading.y * 0.25 })
  heading = keepInCourt(p.pos, heading)
  const open = !onBack && !threat && spaceAhead(state, p, heading, 3.5)
  // Space in front: carry the ball forward (a rotation is no reason to stand still — the ball is
  // carried while it can be, and moved on when the carry stalls).
  if (open) {
    p.moveIntent = { x: heading.x * 0.85, y: heading.y * 0.85 }
    p.sprint = nd > 4
    p.sole = false
  } else {
    // Blocked: do not run into the defender; protect the ball and look for the circulation pass. With
    // the presser right on him he turns away from him (sideways / back) instead of into him.
    let escape =
      nearest && nd < shieldAt + 0.2
        ? normalize({
            x: (p.pos.x - nearest.pos.x) * 1.0 + heading.x * 0.3,
            y: (p.pos.y - nearest.pos.y) * 1.0 + heading.y * 0.3,
          })
        : heading
    // Not straight back towards his own goal with a presser in front (the user, 2026-12-12: the
    // computer kept backing off): he shields it sideways, at most half of the way back.
    const back = escape.y * state.teams[p.team].attackDir
    if (!state.drill && back < -0.5) {
      const sx = Math.abs(escape.x) > 0.15 ? Math.sign(escape.x) : p.pos.x > 0 ? -1 : 1
      escape = normalize({ x: sx, y: -0.5 * state.teams[p.team].attackDir })
    }
    heading = keepInCourt(p.pos, escape)
    // Pinned against a line he works his way back in firmly (a presser leaning on him would
    // otherwise push him and the ball over it).
    const nearLine = COURT.halfWidth - Math.abs(p.pos.x) < 1.5 || COURT.halfLength - Math.abs(p.pos.y) < 1.5
    const k = nearLine ? 0.8 : 0.45
    p.moveIntent = { x: heading.x * k, y: heading.y * k }
    p.sprint = false
    // Close in he keeps it on the sole, body between the opponent and the ball.
    p.sole = nd < (humanNear ? 1.8 : 1.6)
    // Shield: under close pressure turn the back to the opponent, body between him and the ball.
    // Shield from everybody close, not just the nearest (turning his back on one opponent must not
    // show the ball to a second one). Near a line he turns along it, not towards it.
    if (p.sole && nearest) {
      let ax = 0
      let ay = 0
      for (const o of state.players) {
        if (o.team === p.team || o.role === 'GK') continue
        const d = dist(o.pos, p.pos)
        if (d > 3.2) continue
        const w = 1 / Math.max(0.4, d)
        ax += (p.pos.x - o.pos.x) * w
        ay += (p.pos.y - o.pos.y) * w
      }
      const away =
        Math.hypot(ax, ay) > 1e-3 ? normalize({ x: ax, y: ay }) : normalize(sub(p.pos, nearest.pos))
      p.faceTarget = addScaled(p.pos, keepInCourt(p.pos, away), 3)
    }
  }

  if (drawn && customRotationWaits(state, p)) {
    // His moves run, the drawn pass still to come: slowly on.
    p.moveIntent = { x: p.moveIntent.x * 0.3, y: p.moveIntent.y * 0.3 }
    p.sprint = false
  } else if (across && state.drill && myMove?.job !== 'carry' && Math.abs(p.pos.x) <= 1.5) {
    // In the middle with the pass to the other wing still to come: slowly on.
    p.moveIntent = { x: p.moveIntent.x * 0.3, y: p.moveIntent.y * 0.3 }
    p.sprint = false
  }
  if (onBack && onBack.role !== 'GK') {
    // Away from the man, body between him and the ball, facing the way he plays it: back or to a side.
    const away = keepInCourt(p.pos, normalize(sub(p.pos, onBack.pos)))
    p.moveIntent = { x: away.x * 0.5, y: away.y * 0.5 }
    p.sprint = false
    p.sole = true
    p.faceTarget = addScaled(p.pos, away, 3)
  } else if (wingLiftPending(state, p) && (!nearest || state.drill || nd > 1.6)) {
    // The wing lift: on the sole, facing up the line, until the runner is where the ball goes.
    p.moveIntent = { x: 0, y: 0 }
    p.sprint = false
    p.sole = true
    p.faceTarget = { x: p.pos.x, y: p.pos.y + state.teams[p.team].attackDir * 3 }
  }

  if (!decide) return
  const toGoal = dist(p.pos, goal)
  // Pressure, anticipated: a presser arriving within 0.8 s counts already, so the ball is released
  // while the safe option is still open (the human player closes down fast).
  let incoming = Infinity
  for (const o of state.players)
    if (o.team !== p.team && o.role !== 'GK')
      // (The human sprinting at him counts as closer still: the ball goes before he arrives.)
      incoming = Math.min(
        incoming,
        estimateTimeToReach(o, p.pos) * (o.id === state.controlledId ? (o.sprint ? 0.7 : 0.85) : 1),
      )
  // Two opponents closing in (one pressing, another coming to take it from the other side): the
  // ball must go at once — shielding from one leaves it open to the second.
  let close = 0
  for (const o of state.players)
    if (
      o.team !== p.team &&
      o.role !== 'GK' &&
      dist(o.pos, p.pos) < (o.id === state.controlledId ? 3.2 : 2.7)
    )
      close++
  const doubled = close >= 2
  // The deepest player is the last man: he releases it earlier (a presser arriving within a second).
  const last = deepestOutfield(state, p.team) === p.id
  let pressure = Math.max(
    pressureOn(state, p),
    incoming < 0.5 ? 0.6 : incoming < (last ? 1.0 : 0.8) ? 0.45 : 0,
  )
  if (doubled) pressure = Math.max(pressure, 0.85)

  // Lab drill: computer defenders cannot take the ball, so they put no pressure on him (a human
  // defender still does).
  if (state.drill) {
    const human = state.controlledId !== null ? state.players[state.controlledId]! : null
    pressure =
      human && human.team !== p.team ? pressureOn(state, p) * (dist(human.pos, p.pos) < 3 ? 1 : 0) : 0
  }

  const minHold = doubled ? 0.1 : state.ball.lastTouchTeam === p.team && p.aiHoldTimer < 0.3 ? 0.25 : 0.3

  if (p.aiHoldTimer < minHold) return

  // Utility-based decision: every option the carrier has gets a score and the best one is taken.
  let options = carrierOptions(state, p, rng, { open, pressure, toGoal, goal, nearest })
  if (onBack) {
    // Nothing that needs a turn into the man; back or to a side, then a new move.
    options = options.filter((o) => !TURNING.has(o.kind))
    // In the attacking half he may spin off his man instead (once per possession, a dribbling roll):
    // turn and go at goal (the user, 2026-12-07: fewer balls back, get to a shooting position).
    if (
      !state.drill &&
      onBack.role !== 'GK' &&
      !ppCirc &&
      p.pos.y * state.teams[p.team].attackDir > 0 &&
      startChallenge(state, p, onBack, rng, false, true)
    )
      options.push({ kind: 'spin', utility: 0.8, act: () => undefined })
    const set = setBackPass(state, p)
    if (set)
      options.push({
        kind: 'setBack',
        utility: 0.79,
        act: (x) => x.pass(p, sub(set.pos, p.pos), false, set),
      })
  } else if (!state.drill && p.aiHoldTimer > 0.9 && isPivotOnBall(state, p)) {
    // The pivot on the ball with no way to a scoring position (nothing better scored) plays it back
    // to a free man and the move starts again (the user, 2026-12-07: pivot ball, then back). Below his
    // turn, lay-off and shot.
    const set = setBackPass(state, p)
    if (set)
      options.push({
        kind: 'setBack',
        utility: 0.69,
        act: (x) => x.pass(p, sub(set.pos, p.pos), false, set),
      })
  }
  // (Lab drill: the 4-0 shows one of its ways out now.)
  if (exitPending(state, p))
    options = options.filter((o) => o.kind === 'wallPass' || o.kind === 'wingLift' || !DEPTH.has(o.kind))
  if (across) options = options.filter((o) => !depthTooEarly(state, p, o.kind))
  // Space in front and no pressure yet: he carries it into the space first instead of playing it back or
  // square at once (the move on comes when the carry stalls or a defender comes).
  // (Not in a 5 v 4 circulation: the ball is passed on, see below.)
  if (!state.drill && open && pressure < 0.45 && p.aiHoldTimer < 2.2 && !ppCirc)
    options = options.filter((o) => !CARRY_FIRST_SKIPS.has(o.kind))
  // 5 v 4 (either side's flying keeper up): the ball stays on the floor, no lifted ball (the user,
  // 2026-12-08).
  if (flyingAttack(state, p.team)) options = options.filter((o) => o.kind !== 'wingLift')
  // 5 v 4 circulation (the user, 2026-12-23): no shot from range until all five have had it; a man who
  // has not had it yet is the better pass; from a corner not back to the man who gave it (the third man).
  if (ppCirc) {
    if (ppHold) options = options.filter((o) => !SHOTS.has(o.kind))
    // The ball goes round by passes, not dribbles (the user, 2026-12-23: the keeper on the wing seldom
    // got it, the carriers took men on instead).
    // (Not after the circle either: no man takes the block on through its middle, the user 2026-12-23.)
    options = options.filter((o) => !PP_NO_DRIBBLE.has(o.kind))
    // The ball to a man who has not had it yet, along an open lane (the keeper on the V's wing too: no
    // other option plays it back to him).
    const fresh = ppCirc.done ? null : freshCirculationMan(state, p, ppCirc.touched)
    if (fresh)
      options.push({
        kind: 'circulate',
        utility: PP_CIRCULATION.freshPass,
        act: (x) => x.pass(p, sub(fresh.pos, p.pos), false, fresh),
      })
    // From a corner once it has been round: the ball across the goal mouth to the back-post run (the
    // user, 2026-12-23), struck first time; the far-post man of the block can still step across and cut it.
    const far = ppCirc.done && ppCirc.corner ? ppBackPost(state, p) : null
    if (far)
      options.push({
        kind: 'backPost',
        utility: 1.08,
        act: (x) => {
          far.t.aiSetPieceTimer = Math.max(far.t.aiSetPieceTimer, 1.3)
          x.pass(p, sub(far.at, p.pos), true, far.t, undefined, 9)
        },
      })
    options = options.map((o) => {
      const id = passReceiver(o)
      if (id === null) return o
      let u = o.utility
      if (!ppCirc.done && !ppCirc.touched.includes(id)) u += PP_CIRCULATION.fresh
      if (ppCirc.corner && id === ppCirc.passer) u -= PP_CIRCULATION.back
      return u === o.utility ? o : { ...o, utility: u }
    })
  }
  // An own rotation's carrier waits for its drawn pass (he carries meanwhile); a shot is still taken
  // and real pressure frees him.
  // (Somebody closing in, or the pass not coming on: he is free too. The passes of a drawn situation come
  // before a shot while the men are still on their way.)
  if (drawn && (state.drill || (pressure < 0.6 && p.aiHoldTimer < drawnHold(state, p))))
    options = options.filter(
      (o) => OWN_ROTATION_KEEPS.has(o.kind) && !(SHOTS.has(o.kind) && customRotationComing(state, p)),
    )
  // The pohjakasi's circulation is not done: no ball into the pivot yet (see BASE_CIRCULATION).
  if (state.rotationTeam[p.team].base)
    options = options.filter((o) => {
      const id = passReceiver(o)
      return id === null || !pivotNotYet(state, state.players[id]!)
    })
  const best = options.reduce<CarrierOption | null>((b, o) => (!b || o.utility > b.utility ? o : b), null)
  p.aiDecision = best ? best.kind : 'carry'
  if (best) {
    best.act(actions)
    // Pass and move: after a pass forward or across he goes into space for the return (give-and-go).
    if (
      best.kind === 'progressive' ||
      best.kind === 'circulate' ||
      best.kind === 'setBack' ||
      best.kind === 'direct' ||
      best.kind === 'through' ||
      best.kind === 'layoff' ||
      (!state.drill && (best.kind === 'rotationPass' || best.kind === 'pivot' || best.kind === 'switchPlay'))
    )
      passAndMove(state, p)
  }
}

/**
 * The 5 v 4 back-post run (flyingKeeper.ts flyingShapeSpot): a teammate on the far side running in to
 * the back-post spot and a few metres short of it, with no opponent (the keeper aside) within
 * `PP_CIRCULATION.backPostLane` m of the ball's line to that spot (past the man on the carrier): the
 * ball goes along the floor, behind the near-post man and across the goal mouth, into the space as he
 * arrives (the block's far-post man and the keeper shift with him and may still get to it; on the floor,
 * the user 2026-12-08).
 */
function ppBackPost(state: MatchState, p: PlayerState): { t: PlayerState; at: Vec2 } | null {
  const dir = state.teams[p.team].attackDir
  const side = Math.sign(p.pos.x)
  const at = {
    x: -side * PP_CIRCULATION.backPostX,
    y: dir * (COURT.halfLength - PP_CIRCULATION.backPostOut),
  }
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    if (dist(t.aiTarget, at) > 0.8 || dist(t.pos, at) > PP_CIRCULATION.backPostRun) continue
    // (From a metre and a half out: the man on the carrier is beaten by the ball past him.)
    const from = addScaled(p.pos, normalize(sub(at, p.pos)), 1.5)
    const blocked = state.players.some(
      (o) =>
        o.team !== p.team &&
        !o.offCourt &&
        o.role !== 'GK' &&
        dist(closestOnSegment(from, at, o.pos).point, o.pos) < PP_CIRCULATION.backPostLane,
    )
    if (!blocked) return { t, at }
  }
  return null
}

/** The 5 v 4 circulation's next man: one who has not had the ball yet, free, along an open lane. */
function freshCirculationMan(
  state: MatchState,
  p: PlayerState,
  touched: readonly number[],
): PlayerState | null {
  let best: PlayerState | null = null
  let bestScore = -Infinity
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.offCourt || touched.includes(t.id)) continue
    const d = dist(t.pos, p.pos)
    if (d < 3 || d > 17 || keeperRetouchBanned(state, t)) continue
    if (passInterceptable(state, p.team, p.pos, t.pos)) continue
    const lane = laneOpenness(state, p.team, p.pos, t.pos)
    if (lane < 0.9) continue
    const score = lane - d / 20
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

/** Dribbles left out of a 5 v 4 circulation (PP_CIRCULATION). */
const PP_NO_DRIBBLE: ReadonlySet<CarrierOptionKind> = new Set<CarrierOptionKind>([
  'challenge',
  'spin',
  'pisada',
  'isolation',
])

/** Options that only play the ball to a man (their `act` does nothing else). */
const PLAIN_PASSES: ReadonlySet<CarrierOptionKind> = new Set([
  'setBack',
  'direct',
  'through',
  'wingLift',
  'pivot',
  'thirdMan',
  'switchPlay',
  'pivotDrop',
  'progressive',
  'rotationPass',
  'circulate',
  'fallback',
  'escape',
])

/** The man a plain pass option plays it to (null: another kind of option, or into space). */
function passReceiver(o: CarrierOption): number | null {
  if (!PLAIN_PASSES.has(o.kind)) return null
  let id: number | null = null
  const record = {
    pass: (_p: PlayerState, _d: Vec2, _t: boolean, r: PlayerState | null) => (id = r?.id ?? null),
    loft: (_p: PlayerState, r: PlayerState) => (id = r.id),
  }
  o.act(record as unknown as AIActions)
  return id
}

/** A drawn move's carrier keeps the ball for the drawn pass at most this long (s, not in the Lab drill). */
const DRAWN_HOLD = 3
/** ... and a library rotation played as drawn (built in or edited) a short moment only: it is part of the play. */
const LIBRARY_HOLD = 1.2

function drawnHold(state: MatchState, p: PlayerState): number {
  const r = state.rotation[p.team]
  return r && r.countAs !== 'custom' && isPattern(r.countAs) ? LIBRARY_HOLD : DRAWN_HOLD
}
const SHOTS: ReadonlySet<CarrierOptionKind> = new Set(['shoot', 'longShot'])

/** What an own rotation's carrier still does while he waits for its drawn pass. */
const OWN_ROTATION_KEEPS: ReadonlySet<CarrierOptionKind> = new Set([
  'shoot',
  'longShot',
  'emptyNet',
  'ownRotation',
])

/**
 * The ball still has to go across: no ball into depth yet. In a match a real chance is taken all the
 * same (a free man in a scoring position, a run in behind, the pivot with the lane wide open).
 */
function depthTooEarly(state: MatchState, p: PlayerState, kind: CarrierOptionKind): boolean {
  if (!state.drill && (kind === 'direct' || kind === 'through' || kind === 'wallPass')) return false
  if (state.drill && kind === 'circulate') return p.aiHoldTimer < 3
  // (The pivot whenever the ball into his feet is on: open lane, nobody can cut it out. The user,
  // 2026-12-07: more direct, no needless circulation.)
  if (!state.drill && kind === 'pivot') return false
  return DEPTH.has(kind)
}

const DEPTH: ReadonlySet<CarrierOptionKind> = new Set<CarrierOptionKind>([
  'direct',
  'through',
  'progressive',
  'pivot',
  'thirdMan',
  'wallPass',
  'wingLift',
])

/** Balls back or square that wait while he can still carry it into open space. */
const CARRY_FIRST_SKIPS: ReadonlySet<CarrierOptionKind> = new Set<CarrierOptionKind>([
  'circulate',
  'rotationPass',
  'switchPlay',
  'fallback',
])

/** Carrier actions that go up the court: with a man on his back they would need a turn into him. */
const TURNING: ReadonlySet<CarrierOptionKind> = new Set<CarrierOptionKind>([
  'shoot',
  'longShot',
  'emptyNet',
  'direct',
  'through',
  'progressive',
  'pivot',
  'challenge',
  'isolation',
  'thirdMan',
  'wingLift',
])

/** The carrier is the pivot: in the attacking half, at least 2 m ahead of every outfield teammate. */
function isPivotOnBall(state: MatchState, p: PlayerState): boolean {
  const dir = state.teams[p.team].attackDir
  if (p.pos.y * dir < 3) return false
  return !state.players.some(
    (t) =>
      t.team === p.team && t.id !== p.id && t.role !== 'GK' && !t.offCourt && (p.pos.y - t.pos.y) * dir < 2,
  )
}

/**
 * The ball back or to a side for a carrier with a man on his back: the freest outfield teammate not
 * up the court from him, the way to him safe and not through the man (the keeper is not part of it).
 */
function setBackPass(state: MatchState, p: PlayerState): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  let best: PlayerState | null = null
  let bestScore = -Infinity
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    if (Math.abs(t.pos.x) < 4 && coveredBaseRunner(state, t)) continue
    const up = (t.pos.y - p.pos.y) * dir
    const d = dist(t.pos, p.pos)
    if (up > 1.5 || d < (state.drill ? 2.5 : MIN_PASS) || d > 14) continue
    const space = spaceAround(state, t)
    if (space < 1.5 || passInterceptable(state, p.team, p.pos, t.pos)) continue
    if (!state.drill && passIntoMan(state, p.team, p.pos, t.pos)) continue
    const score =
      Math.min(space, 5) +
      Math.min(laneOpenness(state, p.team, p.pos, t.pos), 3) -
      d * 0.12 -
      // (To a side rather than back.)
      Math.max(0, -up - 1.5) * 0.5
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

/** The 1-2 runner has got level with or past every defender between him and his run target. */
function runnerPastDefender(state: MatchState, wall: PlayerState, runner: PlayerState): boolean {
  const dir = state.teams[runner.team].attackDir
  for (const o of state.players) {
    if (o.team === runner.team || o.role === 'GK') continue
    // A defender right on the runner, goal-side of him: the return would run into him.
    if (dist(o.pos, runner.pos) < 1.6 && (o.pos.y - runner.pos.y) * dir > 0.2) return false
  }
  return dist(wall.pos, runner.pos) > 2
}

export type CarrierOptionKind =
  /** The next pass of an own rotation (customRotations.ts). */
  | 'ownRotation'
  | 'shoot'
  | 'longShot'
  /** At the empty net, their keeper up the court (EMPTY_NET). */
  | 'emptyNet'
  | 'direct'
  | 'through'
  | 'challenge'
  /** The spin off the man on his back in the attacking half (a challenge without facing up). */
  | 'spin'
  | 'progressive'
  | 'circulate'
  | 'fallback'
  | 'clear'
  | 'pivot'
  | 'layoff'
  | 'kickOut'
  | 'backPost'
  | 'wallPass'
  | 'pivotDrop'
  | 'rotationPass'
  | 'setBack'
  | 'thirdMan'
  | 'switchPlay'
  | 'pisada'
  | 'isolation'
  | 'wingLift'
  | 'escape'

export interface CarrierOption {
  kind: CarrierOptionKind
  /** Higher is better. Bands keep the futsal priorities; within a band the values compete. */
  utility: number
  act: (actions: AIActions) => void
}

/**
 * Rough expected-goal value of a shot from `pos` (distance, angle, open lane, pressure). Used to
 * compare shooting with passing to a teammate in a better position.
 */
export function shotValue(
  state: MatchState,
  team: TeamId,
  pos: Vec2,
  lane: number,
  pressure: number,
): number {
  const goal = { x: 0, y: state.teams[team].attackDir * COURT.halfLength }
  const d = dist(pos, goal)
  const depth = Math.abs(goal.y - pos.y)
  const angle = Math.abs(pos.x) < depth * 1.6 + 1 ? 1 : 0.35
  const base = clamp(0.55 - (d - 4) * 0.05, 0.02, 0.55)
  return base * angle * (lane > 0.3 ? 1 : 0.45) * (1 - pressure * 0.4)
}

interface CarrierContext {
  open: boolean
  pressure: number
  toGoal: number
  goal: Vec2
  nearest: PlayerState | null
}

/** Shots at an empty net (their keeper up the court as a flying keeper). */
export const EMPTY_NET = {
  /** Their keeper at least this far (m) from his goal. */
  keeperOut: 6,
  /** From at most this far (m). */
  range: 32,
  /** Average speed of the shot (m/s) for the race with the keeper running back. */
  ballSpeed: 14,
} as const

/** All options the carrier has this decision, with utilities (see CarrierOption). */
export function carrierOptions(
  state: MatchState,
  p: PlayerState,
  rng: SeededRandom,
  c: CarrierContext,
): CarrierOption[] {
  const a = p.profile.attributes
  const out: CarrierOption[] = []
  // The Tactical Lab trying an own rotation: its opening pass first, whatever else is on.
  const opening = state.labOpening
  if (opening && opening.from === p.id && p.aiHoldTimer > 0.4) {
    const to = state.players[opening.to]!
    out.push({
      kind: 'ownRotation',
      utility: 5,
      act: (x) => {
        state.labOpening = null
        x.pass(p, sub(to.pos, p.pos), false, to)
      },
    })
  }
  const lane = shootingLane(state, p, c.goal.y)
  // Their keeper up the court (a flying keeper) and the way to the empty net clear: shoot from anywhere.
  const theirKeeper = state.players.find((q) => q.team !== p.team && q.role === 'GK' && !q.offCourt)
  if (
    !state.drill &&
    theirKeeper &&
    dist(theirKeeper.pos, c.goal) > EMPTY_NET.keeperOut &&
    c.toGoal < EMPTY_NET.range &&
    lane > 0.5 &&
    dist(closestOnSegment(p.pos, c.goal, theirKeeper.pos).point, theirKeeper.pos) > 2.5 &&
    // (He would get back to his line before the ball.)
    estimateTimeToReach(theirKeeper, c.goal) > c.toGoal / EMPTY_NET.ballSpeed
  )
    out.push({
      kind: 'emptyNet',
      utility: 1.3,
      act: (x) => x.shoot(p, sub(c.goal, p.pos), clamp(0.35 + c.toGoal * 0.02, 0.45, 0.95)),
    })
  // Shoot from where a shot is worth it (from 10 m+ a keeper with a clear view saves nearly all).
  // (Was 8-10.5 m: shots from 10-11 m even with nobody in the way, easy for the human to cover; the
  // user, 2026-12-09.)
  const shootRange = attr(a.finishing, SHOOTING.range[0], SHOOTING.range[1])
  // Space in front and nobody on him: he takes it in closer instead of shooting from there.
  const takeItIn =
    !state.drill && c.open && c.pressure < SHOOTING.takeInPressure && c.toGoal > SHOOTING.takeInTo
  const angleOk = Math.abs(p.pos.x) < Math.abs(p.pos.y - c.goal.y) * 1.6 + 1
  const myValue = shotValue(state, p.team, p.pos, lane, c.pressure)

  // Shooting band (0.9+): in range with a lane, decided with the player's willingness to shoot.
  // A clear sight of goal (a shot into a defender is blocked), or right in front of it.
  // (Lab drill: no shot from a tight angle or from range — he takes it in.)
  const drillHold = state.drill && (Math.abs(p.pos.x) > 5 || c.toGoal > 9.5)
  if (takeItIn) {
    // (No shot this decision: he carries on, see `open` in carrierBehaviour.)
  } else if (!drillHold && angleOk && c.toGoal < shootRange && (lane > 0.55 || c.toGoal < 6.5)) {
    const chance = clamp(0.35 + (shootRange - c.toGoal) / shootRange + attr(a.decisions, 0, 0.2), 0, 0.95)
    if (rng.chance(chance)) {
      // Close in: a quick low placed shot into the corner; further out: a firmer, slightly higher shot.
      // (From 8.5 m at least 0.5, was 0.42: the keeper simply held it, the user 2026-12-12.)
      const power = c.toGoal < 8.5 ? 0.3 : clamp(0.5 + (c.toGoal - 8.5) / 25, 0.5, 0.65)
      // From the side with a teammate at the back post: low and across to the far post — in, or
      // turned in by him.
      const mate = Math.abs(p.pos.x) > 2.5 ? farPostMate(state, p) : null
      out.push({
        kind: 'shoot',
        utility: 0.9 + myValue * 0.1,
        act: (x) => {
          if (mate) {
            mate.aiSetPieceTimer = Math.max(mate.aiSetPieceTimer, 1.3)
            x.shoot(p, { x: -Math.sign(p.pos.x), y: c.goal.y > p.pos.y ? 0.4 : -0.4 }, 0.3)
          } else x.shoot(p, sub(c.goal, p.pos), power)
        },
      })
    }
  } else if (!state.drill && angleOk && c.toGoal < 14.5 && lane > 0.6) {
    // From distance: worth it when a player screens the keeper's view ("maski"), occasionally
    // otherwise through a wide-open lane.
    const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK')
    const screen = keeper ? screenFactor(state, p, keeper) : 0
    const chance =
      screen > 0.3 ? attr(a.shotPower, 0.12, 0.25) * screen : lane > 1.2 ? attr(a.shotPower, 0.008, 0.025) : 0
    if (chance > 0 && rng.chance(chance))
      out.push({ kind: 'longShot', utility: 0.88, act: (x) => x.shoot(p, sub(c.goal, p.pos), 0.62) })
  }

  // Direct play band (0.8+): a forward pass to a teammate free in a scoring position. If his shot is
  // clearly better than ours (the square ball), it beats our own shot.
  const chance = forwardChance(state, p)
  if (chance) {
    const theirValue = shotValue(state, p.team, chance.player.pos, 1, 0)
    const betterThanShooting = theirValue > myValue * 1.6 + 0.05
    out.push({
      kind: 'direct',
      utility: (betterThanShooting ? 1.0 : 0.8) + theirValue * 0.1,
      act: (x) => x.pass(p, sub(chance.player.pos, p.pos), chance.through, chance.player),
    })
  }

  // Lab drill: the move's runner, free in a better position, gets the ball into his path.
  // (In the 3-1 the pivot comes first when the way to him is open.)
  const practised = state.rotation[p.team]
  const pivotFirst =
    state.teams[p.team].tactics.formation === '3-1' &&
    practised !== null &&
    isPattern(practised.kind) &&
    pivotPass(state, p) !== null
  const drill = pivotFirst ? null : drillRunner(state, p)
  if (drill)
    out.push({
      kind: 'through',
      utility: 1.05,
      act: (x) =>
        // (To the far post: firm, to be tapped in first time.)
        state.rotation[p.team]?.kind === 'backPost'
          ? x.pass(p, sub(drill.pos, p.pos), false, drill, undefined, 9)
          : x.pass(p, sub(drill.pos, p.pos), false, drill),
    })

  // Wing lift: over the defence into the run up the line.
  const lift = wingLiftOption(state, p)
  if (lift)
    out.push({
      kind: 'wingLift',
      utility: 0.87,
      act: (x) => x.loft(p, lift.runner, lift.target, WING_LIFT.apex),
    })

  // A teammate running in behind with an open lane: the through ball into his path.
  const runner = runnerOption(state, p)
  if (runner)
    out.push({ kind: 'through', utility: 0.78, act: (x) => x.pass(p, sub(runner.pos, p.pos), true, runner) })

  // The vertical ball into the pivot: whenever the lane to his feet is open (a marker behind him does
  // not matter), not only once the carry stalls.
  // (The purpose of the pohjakasi: it comes before anything else up the court but a chance.)
  const base31 = attackShape(state, p.team) === '3-1'
  if (p.aiHoldTimer > (base31 ? 0.15 : 0.3)) {
    const pivot = pivotPass(state, p, PIVOT_PASS_LANE)
    if (pivot)
      out.push({
        kind: 'pivot',
        utility: (base31 ? 0.86 : 0.82) + shotValue(state, p.team, pivot.pos, 1, 0) * 0.1,
        act: (x) => x.pass(p, sub(pivot.pos, p.pos), false, pivot, undefined, PIVOT_PASS_ARRIVAL),
      })
  }

  // Out wide near goal with a teammate at the back post: the quick ball across for the tap-in beats
  // a shot from the angle.
  const far = backPostOption(state, p)
  if (far)
    out.push({
      kind: 'backPost',
      // (Above the plain forward pass to the same man: this one is struck first time.)
      utility: 1.08,
      act: (x) => {
        far.aiSetPieceTimer = Math.max(far.aiSetPieceTimer, 1.3)
        x.pass(p, sub(far.pos, p.pos), false, far, undefined, 9)
      },
    })

  // The pivot holding it up: lay it off to a teammate arriving behind him with a better shot, who
  // strikes it first time.
  const lay = layoffOption(state, p, myValue)
  if (lay)
    out.push({
      kind: 'layoff',
      utility: 0.84,
      act: (x) => {
        lay.aiSetPieceTimer = 1.5
        x.pass(p, sub(lay.pos, p.pos), false, lay)
      },
    })

  // Wall pass (1-2): a defender in front, a free teammate beside him and space behind the defender —
  // play it in and run past (more often for a creative player; a strong option is still preferred).
  if (exitPending(state, p) || !out.some((o) => o.utility >= 0.76)) {
    const wp = wallPassOption(state, p)
    // (In the 4-0 it is one of the ways out of the rotation: played nearly whenever it is on.)
    const often = state.teams[p.team].tactics.formation === '4-0' ? 0.35 : 0
    if (wp && rng.chance(exitPending(state, p) ? 1 : attr(a.creativity, 0.35, 0.7) + often))
      out.push({
        kind: 'wallPass',
        // (Just above the third-man ball into the same link: his own run past the man in front of
        // him is the more immediate chance.)
        utility: 0.755,
        act: (x) => {
          startWallPass(state, p, wp.wall, wp.run)
          x.pass(p, sub(wp.wall.pos, p.pos), false, wp.wall)
        },
      })
  }

  // An own rotation: the next of its drawn passes once that man is on his last move (lane open).
  const ownPass = customRotationPassTarget(state, p)
  if (ownPass && p.aiHoldTimer > 0.15)
    out.push({
      kind: 'ownRotation',
      utility: 0.9,
      act: (x) => x.pass(p, sub(ownPass.pos, p.pos), false, ownPass),
    })

  // Third man: the ball into the link while the third man is already on his way.
  const link = thirdManLinkTarget(state, p)
  if (link && !out.some((o) => o.utility >= 0.78))
    out.push({ kind: 'thirdMan', utility: 0.75, act: (x) => x.pass(p, sub(link.pos, p.pos), false, link) })

  // Switch of play: the opponents have shifted over; the ball goes across (or via the deep man).
  const sw = switchPlayTarget(state, p)
  if (sw && p.aiHoldTimer > 0.2)
    out.push({ kind: 'switchPlay', utility: 0.62, act: (x) => x.pass(p, sub(sw.pos, p.pos), false, sw) })

  // Pisada: pressed, he rolls it with the sole into the path of a teammate coming past him.
  if (!out.some((o) => o.utility >= 0.76)) {
    const pis = pisadaOption(state, p)
    if (pis && rng.chance(attr(a.soleControl, 0.15, 0.45)))
      out.push({
        kind: 'pisada',
        utility: 0.745,
        act: (x) => {
          startPisada(state, p, pis.mate, pis.point)
          p.sole = true
          // Into his stride (he is running), softly: a short roll, not a through ball upfield.
          x.pass(p, sub(pis.point, p.pos), false, pis.mate, undefined, 3)
        },
      })
  }

  // Isolation: the corridor has been cleared for his 1 v 1 — take the man on (if it is still 1 v 1).
  // (No dribbles in a 5 v 4 circulation, PP_CIRCULATION.)
  const ppCirc = powerPlayCirculation(state, p)
  const ppPassOnly = ppCirc !== null
  const iso = isolationDefender(state, p)
  if (
    iso &&
    !ppPassOnly &&
    p.aiChallengeTimer <= 0 &&
    !out.some((o) => o.utility >= 0.78) &&
    startChallenge(state, p, iso, rng, true)
  )
    out.push({ kind: 'isolation', utility: 0.77, act: () => undefined })

  // Pivot rotation: the pivot comes short to show; free and with a clear lane he gets it to feet.
  const rot = state.rotation[p.team]
  if (rot?.kind === 'pivot' && rot.carrierId === p.id) {
    const drop = rot.moves.find((m) => m.job === 'drop')
    const pivotMan = drop ? state.players[drop.id]! : null
    if (
      pivotMan &&
      dist(pivotMan.pos, drop!.target) < 2.5 &&
      !passInterceptable(state, p.team, p.pos, pivotMan.pos) &&
      state.players.every((o) => o.team === p.team || o.role === 'GK' || dist(o.pos, pivotMan.pos) > 1.5)
    )
      out.push({
        kind: 'pivotDrop',
        utility: 0.72,
        act: (x) => x.pass(p, sub(pivotMan.pos, p.pos), false, pivotMan),
      })
  }

  // Take the defender on (wing or middle; never the last man). Decided once per possession. Not in the
  // build-up while the rotation offers the ball to a side (the rotation is the way up the court).
  const keepRotating = c.toGoal > 18 && p.aiHoldTimer > 0.3 && rotationPassTarget(state, p) !== null
  // (Not while the back-post man or the wing-lift runner is on his way: the ball to him is the plan.)
  const across = acrossFirst(state, p)
  const awaitingCross = (backPostPending(state, p) || wingLiftPending(state, p)) && c.pressure < 0.75
  if (
    !keepRotating &&
    !awaitingCross &&
    !across &&
    !ppPassOnly &&
    !out.some((o) => o.utility >= 0.78) &&
    startChallenge(state, p, c.nearest, rng)
  )
    out.push({
      kind: 'challenge',
      // (Over the ball forward in the attacking half.)
      utility: !state.drill && p.pos.y * state.teams[p.team].attackDir > 0 ? 0.76 : 0.7,
      act: () => undefined,
    })

  // Play forward once the carry stalls. In the build-up a rotating team is patient: only a clearly safe
  // ball forward, and the pass to a side (the rotation) comes first — it goes on until the pivot can be
  // found to feet.
  const t = state.teams[p.team].tactics
  // (Only in the Lab drill: in a match the rotation is there to open the lane, and an open lane forward
  // is taken. The user, 2026-12-07: more direct, fewer balls back.)
  const patient = !!state.drill && t.rotations && t.formation !== '2-2' && c.toGoal > 17
  if (!c.open || c.pressure > 0.2 || p.aiHoldTimer > attr(a.vision, 0.6, 0.3)) {
    const ahead = progressivePass(state, p, patient && c.pressure < 0.35)
    if (ahead)
      out.push({
        kind: 'progressive',
        utility: (patient ? 0.58 : 0.74) + shotValue(state, p.team, ahead.pos, 1, 0) * 0.1,
        act: (x) => x.pass(p, sub(ahead.pos, p.pos), false, ahead),
      })
  }

  // The rotation keeps going: with nothing better on, the ball goes to a side (the 3-1 middle man to a
  // wing, a wing into the middle; in the 4-0 to his wing or the other central man) and the next run
  // starts. A receiver carrying the ball inside does so first.
  // Not for its own sake: while he can carry it forward (space in front, no pressure) he carries; the
  // pass to a side comes when the carry stalls, pressure comes, or he has had it a while.
  const mine = rotationMove(state, p)
  const carrying =
    mine?.job === 'carry' &&
    dist(p.pos, mine.target) > 1.2 &&
    // (On the way across he takes it all the way into the middle.)
    p.aiHoldTimer < (across && state.drill ? 2.6 : 1.4)
  // (In the 3-1 build-up only into real space: the pohjakasi lives on the ball going from side to side.)
  const roomy =
    state.teams[p.team].tactics.formation !== '3-1' ||
    c.toGoal < 16 ||
    spaceAhead(state, p, { x: 0, y: state.teams[p.team].attackDir }, 6)
  const canCarry = c.open && roomy && !(across && state.drill) && c.pressure < 0.3 && p.aiHoldTimer < 1.5
  // The run of the rotation in progress has to get there first (that is what moves the defence and
  // opens the lane): no new pass to a side before it has, unless pressure forces it.
  // (Isolation: the corridor was cleared for him — he takes his man on, he does not cycle it.)
  const isolating = isolationDefender(state, p) !== null && c.pressure < 0.6
  const runPending = (rotationRunPending(state, p) || isolating) && c.pressure < 0.6
  if (!carrying && !canCarry && !runPending && p.aiHoldTimer > 0.35) {
    const side = rotationPassTarget(state, p)
    if (side)
      out.push({
        kind: 'rotationPass',
        utility: 0.5 + rng.range(0, 0.04),
        act: (x) => x.pass(p, sub(side.pos, p.pos), false, side),
      })
  }

  // Danger zone: in our own third, under pressure, clear it long up the wing rather than risk losing
  // it near our goal (a safe pass, if there is one, still scores higher).
  const ownGoal = { x: 0, y: -c.goal.y }
  if (dist(p.pos, ownGoal) < 13 && c.pressure > 0.4) {
    // Either wing, well up the court: the side nobody can cut it out on, else the one further from
    // the human player (who reads a long ball best), else his own side.
    const human = state.controlledId !== null ? state.players[state.controlledId]! : null
    // (The longer clearance against a human team only: computer v computer stays as it was.)
    const vsHuman = state.humanTeam !== null && state.humanTeam !== p.team
    const cands = [1, -1].map((side) => {
      const target = { x: side * 6.5, y: c.goal.y * (vsHuman ? CLEAR_LONG.depth : 0.25) }
      // Kicked straight into the presser in front of him it is just a block: not that way.
      const along = normalize(sub(target, p.pos))
      const blocked = state.players.some((o) => {
        if (o.team === p.team) return false
        const rel = sub(o.pos, p.pos)
        const t = rel.x * along.x + rel.y * along.y
        return t > -0.2 && t < 3.5 && Math.abs(rel.x * -along.y + rel.y * along.x) < 1.3
      })
      if (blocked) return { target, score: -Infinity }
      const safe = !passInterceptable(state, p.team, p.pos, target)
      const fromHuman = human && human.team !== p.team ? dist(human.pos, target) : 0
      const own = side === (Math.sign(p.pos.x) || 1) ? 0.5 : 0
      return { target, score: (safe ? 10 : 0) + fromHuman * 0.3 + own }
    })
    const pick = cands[0]!.score >= cands[1]!.score ? cands[0]! : cands[1]!
    // Only a clearance nobody can cut out — or any, when he is right under it.
    if (pick.score >= 10 || (pick.score > -Infinity && pressureOn(state, p) > 0.8))
      out.push({
        kind: 'clear',
        utility: 0.35,
        act: (x) =>
          x.pass(p, sub(pick.target, p.pos), true, null, undefined, vsHuman ? CLEAR_LONG.arrival : 9),
      })
  }

  // Keep the ball moving: carry it while there is space, then circulate (back / across).
  // (The ball moves on before the pressure arrives: an easy pass while it is still easy.)
  const circulateAfter = c.open ? attr(a.creativity, 1.1, 1.6) : attr(a.decisions, 0.9, 0.5)
  // (A rotation run still on its way: he keeps the ball for it unless the pressure is real.)
  const waitForRun =
    (rotationRunPending(state, p) || isolationDefender(state, p) !== null) &&
    c.pressure < 0.6 &&
    p.aiHoldTimer < (state.drill ? 3 : 2)
  if (!waitForRun && (c.pressure > 0.45 || p.aiHoldTimer > circulateAfter)) {
    const safe = safePassOption(state, p, c.pressure, rng)
    // Nothing on ahead or to a side yet and no real pressure: he keeps it a moment longer (a lane may
    // open) rather than playing it back at once.
    const back = safe !== null && (p.pos.y - safe.pos.y) * state.teams[p.team].attackDir > 2.5 && !state.drill
    // (Longer and under more pressure than before: the user, 2026-12-07, too many balls back.)
    // (Then he carries / shields and looks again: a lane forward or a 1v1 may come.)
    // In the attacking half he holds it under more pressure still (shields, the 1v1 or a lane forward).
    const att = !state.drill && p.pos.y * state.teams[p.team].attackDir > 0
    if (back && c.pressure < (att ? 0.8 : 0.7) && p.aiHoldTimer < circulateAfter + 2.6) return out
    if (safe)
      out.push({ kind: 'circulate', utility: 0.4, act: (x) => x.pass(p, sub(safe.pos, p.pos), false, safe) })
    else {
      // Nothing safe: under heavy pressure or after holding too long, the best available option.
      const fallback = bestPassOption(state, p, rng)
      // A pass an opponent can cut out is not worth it: shield and carry instead (only under the very
      // heaviest pressure does he risk it).
      // With a presser right on him, a ball played past the presser is the one he blocks or steps
      // into: under that pressure only a pass away from him counts as safe.
      const presser =
        c.nearest && c.nearest.role !== 'GK' && dist(c.nearest.pos, p.pos) < 1.6 ? c.nearest : null
      const pastPresser = (to: PlayerState) => {
        if (!presser) return false
        const a1 = normalize(sub(to.pos, p.pos))
        const a2 = normalize(sub(presser.pos, p.pos))
        return a1.x * a2.x + a1.y * a2.y > 0.35
      }
      // Not forced: only a pass nobody can step into even reacting at once, to a man with room to take
      // it. Otherwise he keeps it (shields, waits) or plays it away from the presser.
      const risky = fallback
        ? passInterceptable(state, p.team, p.pos, fallback.player.pos, 0) ||
          (!state.drill && passIntoMan(state, p.team, p.pos, fallback.player.pos)) ||
          pastPresser(fallback.player) ||
          spaceAround(state, fallback.player) < 1.6
        : true
      // Pinned (an opponent right on him for a while): shielding for ever only ends with the ball
      // over the line, so the best pass is played even if it is risky. Pressed tight, the pass away
      // from the presser (he cannot get to it) is the way out at once.
      const pinned = (state.drill ? c.pressure : pressureOn(state, p)) > 0.85 && p.aiHoldTimer > 2
      const escape =
        (pinned || (presser && c.pressure > 0.8)) && c.nearest
          ? pinnedPass(state, p, c.nearest, pinned)
          : null
      // (A ball back in the attacking half only under the heaviest pressure.)
      const fallbackBack =
        !!fallback &&
        !state.drill &&
        p.pos.y * state.teams[p.team].attackDir > 0 &&
        (p.pos.y - fallback.player.pos.y) * state.teams[p.team].attackDir > 2.5
      const fallbackAt = fallbackBack ? 0.85 : 0.7
      if (fallback && !risky && (c.pressure > fallbackAt || p.aiHoldTimer > attr(a.creativity, 2.6, 3.4)))
        out.push({
          kind: 'fallback',
          utility: 0.25,
          act: (x) => x.pass(p, sub(fallback.player.pos, p.pos), false, fallback.player),
        })
      else if (escape)
        out.push({
          kind: 'escape',
          utility: 0.25,
          act: (x) => x.pass(p, sub(escape.pos, p.pos), false, escape),
        })
      else if (pinned && p.aiHoldTimer > 2.6 && p.pos.y * state.teams[p.team].attackDir < 0) {
        // Nobody to pass to: knock it off the line for a kick-in rather than lose it near goal. Only
        // in his own half (the user, 2026-12-09: kicked out up the court it just gave them the ball).
        const side = Math.sign(p.pos.x) || 1
        // Straight out over the near touch line (not towards a teammate the presser would reach).
        const out2 = { x: side * (COURT.halfWidth + 2), y: p.pos.y }
        out.push({
          kind: 'kickOut',
          utility: 0.2,
          act: (x) => x.pass(p, sub(out2, p.pos), false, null, 0.5, 4),
        })
      }
    }
  }
  // Back post: while the man is still on his way to the far post the carrier keeps it (shields,
  // carries) for the ball across — only a clearly better chance (the cross itself, a free man in a
  // scoring position) goes before it, unless the pressure is real.
  if (backPostPending(state, p) && c.pressure < 0.75)
    return out.filter(
      // (A good sight of goal is taken all the same.)
      (o) => o.kind === 'backPost' || o.utility >= 1 || (o.kind === 'shoot' && Math.abs(p.pos.x) < 4),
    )

  return out
}

/**
 * Pinned by a presser (he is right on him, the carrier shielding with his back to him): a pass away
 * from the presser cannot be cut out by him, so he is left out of the interception check for those;
 * the most open such teammate (the keeper only if nothing else) is played.
 */
function pinnedPass(
  state: MatchState,
  p: PlayerState,
  presser: PlayerState,
  /** The keeper only once he has shielded it for a while with nothing else on (the last resort). */
  allowKeeper: boolean,
): PlayerState | null {
  const away = normalize(sub(p.pos, presser.pos))
  let best: PlayerState | null = null
  let bestScore = -Infinity
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.offCourt) continue
    // Not to a keeper who may not touch it again (he has just played it in his half): it rolls past him.
    if (keeperRetouchBanned(state, t) || (t.role === 'GK' && !allowKeeper)) continue
    const to = sub(t.pos, p.pos)
    const d = Math.hypot(to.x, to.y)
    // (At least 3 m, was 2: a one-metre ball to a man beside him, the user 2026-12-12.)
    if (d < 3 || d > 18) continue
    // Away from him: the human player, glued on and quick to turn, needs it clearly behind him.
    const minAway = presser.id === state.controlledId ? 0.75 : 0.3
    if ((to.x * away.x + to.y * away.y) / d < minAway || (presser.id === state.controlledId && d > 13))
      continue
    // Not forced either: nobody may get to it even reacting at once (the presser included: a ball
    // knocked just past him is the one he steps into), and the receiver has room to take it.
    if (passInterceptable(state, p.team, p.pos, t.pos, 0)) continue
    const space = spaceAround(state, t)
    if (space < 1.6 && t.role !== 'GK') continue
    // The keeper: the very last resort (only if no outfield player is free of the presser).
    const score = Math.min(space, 4) - (t.role === 'GK' ? 6 : 0) - d / 20
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

/**
 * The clearance from our own third: up a wing to `depth` x half length into their half, arriving at
 * `arrival` m/s, against a human team (otherwise 0.25 and 9, as it was everywhere: against the human
 * chasing the ball it fell short in our half and he won it, 14 of the ~52 balls lost there in 36 min;
 * the user, 2026-12-12).
 */
export const CLEAR_LONG = { depth: 0.45, arrival: 11.5 } as const

/** Distance from `t` to the nearest opponent (outfield or keeper). */
function spaceAround(state: MatchState, t: PlayerState): number {
  let space = Infinity
  for (const o of state.players) if (o.team !== t.team) space = Math.min(space, dist(o.pos, t.pos))
  return space
}

/**
 * Never dribble the ball out: near a touch line or goal line a heading that points out of the court
 * is turned back along the line and a little inwards (escaping a presser, bending round him or a
 * challenge down the line all used to run the ball over the line).
 */
export function keepInCourt(pos: Vec2, heading: Vec2): Vec2 {
  const margin = 1.8
  let { x, y } = heading
  const nearX = COURT.halfWidth - Math.abs(pos.x)
  if (nearX < margin && Math.sign(x) === Math.sign(pos.x)) {
    const k = 1 - Math.max(0, nearX) / margin
    x = x * (1 - k) - Math.sign(pos.x) * 0.35 * k
  }
  const nearY = COURT.halfLength - Math.abs(pos.y)
  if (nearY < margin && Math.sign(y) === Math.sign(pos.y)) {
    const k = 1 - Math.max(0, nearY) / margin
    y = y * (1 - k) - Math.sign(pos.y) * 0.35 * k
  }
  const l = Math.hypot(x, y)
  return l > 1e-3 ? { x: x / l, y: y / l } : { x: -Math.sign(pos.x) || 1, y: 0 }
}

/** A teammate at the far post (opposite side, close to the line) to turn a ball across in. */
function farPostMate(state: MatchState, p: PlayerState): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    const depth = (goalY - t.pos.y) * dir
    if (depth > 0.5 && depth < 5 && Math.sign(t.pos.x) !== Math.sign(p.pos.x) && Math.abs(t.pos.x) < 3.5)
      return t
  }
  return null
}

/**
 * The ball across to the back post: the carrier out wide (2.5 m+ off the middle) within 14 m of the
 * goal line, a teammate within about two metres of the far post (for the tap-in into the empty net), and
 * the ball across safe from interception.
 */
function backPostOption(state: MatchState, p: PlayerState): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  if (Math.abs(p.pos.x) < 2.5 || (goalY - p.pos.y) * dir > 14) return null
  const side = Math.sign(p.pos.x)
  const farPost = { x: -side * COURT.goalHalfWidth, y: goalY }
  let best: PlayerState | null = null
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    // There, or arriving as the ball does: within about two metres of the far post, off the line, on
    // the far side (a runner stops at his target: he is not extrapolated past it).
    const tBall = dist(p.pos, t.pos) / 12 + 0.15
    const arrives = t.aiState === 'run' && dist(t.pos, t.aiTarget) < Math.hypot(t.vel.x, t.vel.y) * tBall
    const at = arrives ? t.aiTarget : { x: t.pos.x + t.vel.x * tBall, y: t.pos.y + t.vel.y * tBall }
    const depth = (goalY - at.y) * dir
    if (depth < 0.5 || Math.sign(at.x) === side || dist(at, farPost) > 2.2) continue
    // Nearly there when it is played (with the time of the Lab drill: there).
    if (dist(t.pos, farPost) > (state.drill ? 2.4 : 3.5)) continue
    // A teammate in the line of the ball (the man at the front of the area) would take it.
    const inLine = (o: PlayerState) =>
      o.team === p.team &&
      o.id !== p.id &&
      o.id !== t.id &&
      dist(closestOnSegment(p.pos, at, o.pos).point, o.pos) < 0.8
    if (state.players.some(inLine)) continue
    // The keeper counts only if he is right in the line of the ball across (the ball goes past him).
    const keeperAside = (o: PlayerState) =>
      o.role === 'GK' && dist(closestOnSegment(p.pos, at, o.pos).point, o.pos) > 1.2
    if (passInterceptable(state, p.team, p.pos, at, 0.12, keeperAside)) continue
    if (!best || Math.abs(t.pos.x) < Math.abs(best.pos.x)) best = t
  }
  return best
}

/**
 * Lay-off: the most advanced player (the pivot) with the ball in the attacking half plays it back to a
 * teammate arriving 2-7.5 m behind him who has a clearly better shot (a first-time strike).
 */
function layoffOption(state: MatchState, p: PlayerState, myValue: number): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  if (p.pos.y * dir < 0) return null
  for (const t of state.players)
    if (t.team === p.team && t.role !== 'GK' && t.id !== p.id && (t.pos.y - p.pos.y) * dir > 2.5) return null
  let best: PlayerState | null = null
  // With his back to goal his own shot is worth much less (he has to turn first).
  const goalDir = { x: -p.pos.x, y: dir * COURT.halfLength - p.pos.y }
  const facingGoal =
    (Math.cos(p.facing) * goalDir.x + Math.sin(p.facing) * goalDir.y) / Math.hypot(goalDir.x, goalDir.y)
  const own = facingGoal < 0 ? myValue * 0.5 : myValue
  let bestV = own * 1.3 + 0.03
  for (const t of state.players) {
    if (t.team !== p.team || t.role === 'GK' || t.id === p.id) continue
    const back = (p.pos.y - t.pos.y) * dir
    const d = dist(t.pos, p.pos)
    if (back < -2 || d < (state.drill ? 2 : MIN_PASS - 0.5) || d > 7.5) continue
    let space = Infinity
    for (const o of state.players)
      if (o.team !== p.team && o.role !== 'GK') space = Math.min(space, dist(o.pos, t.pos))
    if (space < 1.4 || passInterceptable(state, p.team, p.pos, t.pos)) continue
    const v = shotValue(state, p.team, t.pos, 1, 0)
    if (v > bestV) {
      bestV = v
      best = t
    }
  }
  return best
}

/**
 * Pass and move: after releasing the ball the passer runs forward into space (a free lane, not the
 * deepest player, not if a run is already on), so the receiver can play it back into his path.
 */
function passAndMove(state: MatchState, p: PlayerState): void {
  if (p.role === 'GK' || deepestOutfield(state, p.team) === p.id || p.aiRunCooldown > 0) return
  if (state.players.some((t) => t.team === p.team && t.id !== p.id && t.aiRunTimer > 0)) return
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  // Forward and a little towards the middle, stopping short of the goal. From a wing with the line
  // open: straight up the line, in behind (the user, 2026-12-07: more runs in behind after a pass).
  const lane = (target: Vec2) =>
    state.players.every((o) => {
      if (o.team === p.team || o.role === 'GK') return true
      const { point } = closestOnSegment(p.pos, target, o.pos)
      return dist(point, o.pos) >= 1.8
    })
  const yUp = (m: number) => clamp(p.pos.y + dir * m, -COURT.halfLength + 4, COURT.halfLength - 4)
  const line = { x: Math.sign(p.pos.x) * (COURT.halfWidth - 1.5), y: yUp(9) }
  let target = { x: clamp(p.pos.x * 0.7, -7.5, 7.5), y: yUp(7) }
  if (!state.drill && Math.abs(p.pos.x) > 3.5 && (goalY - line.y) * dir >= 4 && lane(line)) target = line
  if ((goalY - target.y) * dir < 4 || !lane(target)) return
  p.aiRunTarget = target
  p.aiRunTimer = 1.8
  p.aiRunCooldown = 6
}

/**
 * Two on the keeper (2 v 0): the carrier is through on goal and a teammate is up with him, every
 * opponent outfield player behind both of them. Returns that teammate.
 */
export function twoOnKeeperMate(state: MatchState, p: PlayerState): PlayerState | null {
  const dir = state.teams[p.team].attackDir
  const goalY = dir * COURT.halfLength
  const depth = (q: PlayerState) => (goalY - q.pos.y) * dir
  const myDepth = depth(p)
  if (myDepth > 18 || myDepth < 1) return null
  let best: PlayerState | null = null
  for (const t of state.players) {
    if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
    const d = depth(t)
    // Up with him (at most 4.5 m behind), not off at a touch line or past the goal line.
    if (d < 0.5 || d > myDepth + 4.5 || Math.abs(t.pos.x) > 8.5 || dist(t.pos, p.pos) > 12) continue
    if (!best || d < depth(best)) best = t
  }
  if (!best) return null
  // He keeps up: in front of goal by the time the carrier gets there. Otherwise it is a 1 v 0 (the
  // carrier goes and finishes; nobody is waited for).
  const finish = { x: clamp(p.pos.x * 0.7, -2.5, 2.5), y: goalY - dir * 5.5 }
  const mateAt = { x: clamp(best.pos.x, -3, 3), y: goalY - dir * 4.5 }
  if (estimateTimeToReach(best, mateAt) > estimateTimeToReach(p, finish) + 1) return null
  const lastDepth = Math.max(myDepth, depth(best))
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK') continue
    // (Lab drill: the computer defenders are cones.)
    if (state.drill && o.id !== state.controlledId) continue
    if (depth(o) < lastDepth + 0.5) return null
  }
  return best
}

/** Where the second man runs in a 2 v 0: level with the carrier on the other side, then the back post. */
export function twoOnKeeperSpot(state: MatchState, carrier: PlayerState, mate: PlayerState): Vec2 {
  const dir = state.teams[carrier.team].attackDir
  const goalY = dir * COURT.halfLength
  const carrierDepth = (goalY - carrier.pos.y) * dir
  const side =
    Math.abs(carrier.pos.x) > 0.6 ? -Math.sign(carrier.pos.x) : Math.sign(mate.pos.x - carrier.pos.x) || 1
  // Far out he stays wide (a pass across the keeper is then easy); close in he arrives at the post.
  const wide = clamp(1.8 + (carrierDepth - 5) * 0.35, 1.8, 4.5)
  const depth = clamp(carrierDepth - 3.5, 1.5, 12)
  return { x: side * wide, y: goalY - dir * depth }
}

/** An outfield opponent stands right in the line from the carrier to `to`. */
function blockedByOpponent(state: MatchState, p: PlayerState, to: Vec2): boolean {
  return state.players.some(
    (o) =>
      o.team !== p.team && o.role !== 'GK' && dist(closestOnSegment(p.pos, to, o.pos).point, o.pos) < 0.7,
  )
}

/** A heading bent round anybody standing right in the way (instead of running into him). */
function roundOpponents(state: MatchState, p: PlayerState, towards: Vec2): Vec2 {
  let heading = towards
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK') continue
    const rel = sub(o.pos, p.pos)
    const ahead = rel.x * heading.x + rel.y * heading.y
    const side = rel.x * -heading.y + rel.y * heading.x
    if (ahead < 0 || ahead > 2.5 || Math.abs(side) > 1.2) continue
    const s = side > 0 ? -1 : 1
    heading = normalize({ x: heading.x + -heading.y * s * 0.9, y: heading.y + heading.x * s * 0.9 })
  }
  return heading
}

/**
 * The 2 v 0 finish: the carrier drives at goal and draws the keeper; once close (or the keeper comes
 * out at him) he squares it across to the free man for the tap-in into the empty net. If the keeper
 * stays across to cut out the pass, or the lane is blocked, he finishes himself into the side the
 * keeper has left. Mostly the safe choice (not every time: a 2 v 0 is not a certain goal).
 */
function twoOnKeeperBehaviour(
  state: MatchState,
  p: PlayerState,
  mate: PlayerState,
  goal: Vec2,
  actions: AIActions,
  decide: boolean,
): void {
  const dir = state.teams[p.team].attackDir
  // Drive at the goal on his own side of it (the keeper has to come across to him).
  const target = { x: clamp(p.pos.x * 0.7, -2.5, 2.5), y: goal.y - dir * 4 }
  const heading = roundOpponents(state, p, normalize(sub(target, p.pos)))
  p.moveIntent = { x: heading.x * 0.9, y: heading.y * 0.9 }
  p.sole = false
  const toGoal = dist(p.pos, goal)
  p.sprint = toGoal > 10
  // The second man strikes whatever comes to him first time.
  mate.aiSetPieceTimer = Math.max(mate.aiSetPieceTimer, 1.5)
  if (!decide || p.aiHoldTimer < 0.2) return
  const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK') ?? null
  const keeperDist = keeper ? dist(keeper.pos, p.pos) : Infinity
  const mateToGoal = dist(mate.pos, goal)
  const close = toGoal < 6.5 || keeperDist < 3.5 || (p.pos.y - target.y) * dir > 0
  if (!close) return
  // Pass across: the second man is in front of goal and the keeper is not in the line of the ball.
  const keeperAside = (o: PlayerState) =>
    o.role === 'GK' && dist(closestOnSegment(p.pos, mate.pos, o.pos).point, o.pos) > 1.3
  // (Somebody standing in the line shuts it in the Lab drill too.)
  const laneOpen =
    !passInterceptable(state, p.team, p.pos, mate.pos, 0.12, keeperAside) &&
    !blockedByOpponent(state, p, mate.pos)
  // In front of goal for the tap-in: the ball goes as soon as he is close enough.
  const mateReady = mateToGoal < 5.5 && Math.abs(mate.pos.x) < 4.5 && dist(mate.pos, p.pos) > 2.5
  // Keeper cheating across to the second man's side (covering the pass): the carrier's side is open.
  const side = Math.sign(mate.pos.x - p.pos.x) || 1
  const keeperCoversPass = keeper !== null && keeper.pos.x * side > 0.8 && keeperDist > 2.5
  // The ball across for the sure goal whenever it is on; he shoots himself only when it is not.
  if (laneOpen && mateReady) {
    p.aiDecision = 'twoOnKeeperPass'
    // Firm and to his feet, a touch ahead of him towards the goal (he is arriving).
    const to = { x: mate.pos.x + mate.vel.x * 0.15, y: mate.pos.y + mate.vel.y * 0.15 }
    actions.pass(p, sub(to, p.pos), false, mate, undefined, 8)
    mate.aiSetPieceTimer = Math.max(mate.aiSetPieceTimer, 1.8)
    return
  }
  // No standing about for him: carried on only while he is a moment from being ready, with the
  // way to him open. Otherwise the carrier finishes himself.
  const soon = mateToGoal < 7.5 || estimateTimeToReach(mate, twoOnKeeperSpot(state, p, mate)) < 0.6
  // (X1.2: with the ball only now and then at his feet, a decision often comes early, the mate still on
  // his way; while there is room in front of the keeper he carries on for him instead of shooting.)
  const room = keeperDist > TWO_ON_KEEPER.carryKeeper && toGoal > TWO_ON_KEEPER.carryGoal
  if (!keeperCoversPass && !mateReady && laneOpen && room && (soon || toGoal > TWO_ON_KEEPER.waitFrom)) return
  // Finish himself: placed low into the corner the keeper is not covering.
  const kx = keeper ? keeper.pos.x : 0
  const corner = kx > p.pos.x * 0.3 ? -1 : 1
  p.aiDecision = 'twoOnKeeperShot'
  actions.shoot(p, { x: corner, y: dir * 0.4 }, 0.3)
  p.aiBreakawayCorner = 0
}

/**
 * Breakaway: no outfield opponent goal-side of the carrier near the line to goal (a defender level
 * with him or chasing from behind does not count). Only in the attacking half.
 */
export function isBreakaway(state: MatchState, p: PlayerState, goal: Vec2): boolean {
  const dir = state.teams[p.team].attackDir
  const toGoal = dist(p.pos, goal)
  if (toGoal > COURT.halfLength || toGoal < 2) return false
  // Lab drill: once the practised move has done its job (the ball came out of it, close to goal),
  // the computer defenders are cones — the finish is played against the keeper.
  const drillFinish = state.drill && toGoal < (afterExit(state, p) ? 20 : 18) && drillMoveDone(state, p)
  for (const o of state.players) {
    if (o.team === p.team || o.role === 'GK') continue
    if (drillFinish && o.id !== state.controlledId) continue
    const ahead = (o.pos.y - p.pos.y) * dir
    // Behind him, or level but out to the side: not in the way (a duel at his shoulder still is).
    if (ahead < -0.3 || (ahead < 0.6 && Math.abs(o.pos.x - p.pos.x) > 1.5)) continue
    const { point } = closestOnSegment(p.pos, goal, o.pos)
    if (dist(point, o.pos) < 2.6) return false
  }
  return true
}

/**
 * One-on-one with the keeper: run at goal and, once close (or when a defender or the keeper closes
 * in), finish with a placed low shot into the near or far corner. Mostly placed (keeper can at best
 * parry), sometimes struck firmer (he may hold it).
 */
function breakawayBehaviour(
  state: MatchState,
  p: PlayerState,
  goal: Vec2,
  actions: AIActions,
  rng: SeededRandom,
  decide: boolean,
): void {
  const a = p.profile.attributes
  const dir = state.teams[p.team].attackDir
  // Pick the corner once per breakaway: far corner (across the keeper) or near corner.
  if (p.aiBreakawayCorner === 0) {
    if (p.aiDecision === 'roundKeeper' || p.aiDecision === 'dragKeeper') p.aiDecision = ''
    const nearSide = Math.abs(p.pos.x) > 0.8 ? Math.sign(p.pos.x) : rng.chance(0.5) ? 1 : -1
    p.aiBreakawayCorner = rng.chance(0.6) ? -nearSide : nearSide
  }
  // Run towards a point in front of goal, slightly off-centre so the angle stays open.
  // (Lab drill: the practised finish cuts in towards the middle first.)
  const target = state.drill
    ? { x: clamp(p.pos.x * 0.3, -1.5, 1.5), y: goal.y - dir * 5.5 }
    : { x: clamp(p.pos.x * 0.6, -3, 3), y: goal.y - dir * 5.5 }
  const heading = roundOpponents(state, p, normalize(sub(target, p.pos)))
  p.moveIntent = { x: heading.x * 0.9, y: heading.y * 0.9 }
  let chaser = Infinity
  let keeperDist = Infinity
  for (const o of state.players) {
    if (o.team === p.team) continue
    const d = dist(o.pos, p.pos)
    if (o.role === 'GK') keeperDist = d
    // (Lab drill: a computer defender jogging alongside is no chaser.)
    else if (!state.drill || o.id === state.controlledId) chaser = Math.min(chaser, d)
  }
  const toGoal = dist(p.pos, goal)
  p.sprint = toGoal > 11 && chaser < 4
  p.sole = false
  // 1 v 0 against a keeper who comes out (the user, 2026-12-16): no chip; he goes round him, or
  // carries it across and makes him move, and finishes into the gap (`BREAKAWAY_FINISH`).
  const gk = state.players.find((q) => q.team !== p.team && q.role === 'GK' && !q.offCourt)
  if (gk && !state.drill && keeperFinish(state, p, gk, goal, toGoal, chaser, actions, decide)) return
  if (!decide || p.aiHoldTimer < 0.2) return
  // Take it in close (a 1 v 1 from 8-10 m is a save for a keeper who has narrowed the angle).
  const shootAt = attr(a.composure, 7.5, 6)
  const angleOk = Math.abs(p.pos.x) < Math.abs(p.pos.y - goal.y) * 1.6 + 1
  // Forced to finish early only with the chaser right on him (he keeps going while he can).
  // (Lab drill: past the point but still out wide, he keeps cutting in rather than shoot from the angle.)
  const passed = (p.pos.y - target.y) * dir > 0 && !(state.drill && Math.abs(p.pos.x) > 3 && toGoal > 3)
  const forced = (chaser < 0.9 && toGoal < 9) || keeperDist < 3.2 || passed
  if (!angleOk || (toGoal > shootAt && !forced)) return
  // Forced to finish from further out (keeper rushing out, a chaser on him): a teammate free closer
  // in gets the square ball instead of a shot the keeper will save.
  if (toGoal > shootAt) {
    const mate = forwardChance(state, p)
    if (mate && dist(mate.player.pos, goal) < toGoal - 2) {
      p.aiDecision = 'breakawaySquare'
      actions.pass(p, sub(mate.player.pos, p.pos), false, mate.player)
      p.aiBreakawayCorner = 0
      return
    }
  }
  // (The chip over a keeper rushing out is gone, the user 2026-12-16: he goes round him or drags him
  // across instead, `keeperFinish`; the drill keeps its placed finish.)
  const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK')
  // Corner choice as lateral input (planShot aims at the corner on that side). Close in a placed
  // side-foot; further out it needs pace to beat the keeper.
  // With a chaser on his shoulder he places it (a firm shot under that pressure goes anywhere).
  // (Lab drill: the practised finish is always the placed one.)
  const placed = rng.chance(attr(a.finishing, 0.55, 0.85)) || (chaser < 1.5 && toGoal < 10) || state.drill
  const power =
    toGoal < 8 || (placed && toGoal < 10) ? (placed ? 0.3 : 0.45) : clamp(0.45 + (toGoal - 8) / 20, 0.45, 0.6)
  // The corner he can see more of: the bigger gap between the keeper and a post (decided now, from
  // where the keeper actually stands; the earlier choice only when the gaps are about equal).
  if (keeper) {
    const gapRight = POST_X - keeper.pos.x
    const gapLeft = keeper.pos.x + POST_X
    if (Math.abs(gapRight - gapLeft) > 0.35) p.aiBreakawayCorner = gapRight > gapLeft ? 1 : -1
  }
  p.aiDecision = 'breakawayShot'
  actions.shoot(p, { x: p.aiBreakawayCorner, y: dir * 0.4 }, power)
  p.aiBreakawayCorner = 0
}

/**
 * Finishing a 1 v 0 against the keeper (the user, 2026-12-16: the basic futsal ways, no chip):
 * - he comes to meet him (within `roundFrom` m, more than `outFrom` m off his line): go round him,
 *   cutting sharply to the side away from where he stands;
 * - he stays on his line and the carrier is inside `dragFrom` m: carry it across the goal to make him
 *   move with it.
 * Either way the shot comes the moment a low ball to one post passes the keeper by `clear` m (out of
 * his reach), into that side; too close or too wide for it, the normal finish takes over.
 */
export const BREAKAWAY_FINISH = {
  roundFrom: 3,
  outFrom: 1.6,
  dragFrom: 8,
  clear: 1.3,
  maxX: 5,
} as const

/** Round the keeper or drag him across (`BREAKAWAY_FINISH`); true while it steers the carrier. */
function keeperFinish(
  state: MatchState,
  p: PlayerState,
  gk: PlayerState,
  goal: Vec2,
  toGoal: number,
  chaser: number,
  actions: AIActions,
  decide: boolean,
): boolean {
  const F = BREAKAWAY_FINISH
  const dir = state.teams[p.team].attackDir
  const out = Math.abs(gk.pos.y - goal.y)
  const kd = dist(gk.pos, p.pos)
  const rounding = p.aiDecision === 'roundKeeper'
  const dragging = p.aiDecision === 'dragKeeper'
  // (A chaser right on him, right on the line or out wide past the post: the normal finish.)
  const deep = Math.abs(p.pos.y - goal.y)
  if (chaser < 1.2 || deep < 1.2 || (Math.abs(p.pos.x) > POST_X + 2 && deep < 3)) return false
  if (!rounding && !dragging) {
    if (kd < F.roundFrom && out > F.outFrom) p.aiDecision = 'roundKeeper'
    else if (out <= F.outFrom && toGoal < F.dragFrom && toGoal > 3.5 && chaser > 4)
      p.aiDecision = 'dragKeeper'
    else return false
    // Across, away from the side the keeper stands to; level with him, back across from the side he came.
    const dx = gk.pos.x - p.pos.x
    p.aiBreakawayCorner =
      Math.abs(dx) > 0.3 ? -Math.sign(dx) : Math.abs(p.pos.x) > 0.5 ? -Math.sign(p.pos.x) : 1
  }
  // The shot, once a low ball to one post goes past him out of his reach.
  if (decide && p.aiHoldTimer >= 0.2) {
    let best = 0
    let bestClear: number = F.clear
    for (const s of [-1, 1]) {
      const aim = { x: s * (POST_X - 0.35), y: goal.y }
      const { point } = closestOnSegment(state.ball.pos, aim, gk.pos)
      const c = dist(point, gk.pos)
      if (c > bestClear) {
        bestClear = c
        best = s
      }
    }
    if (best !== 0) {
      p.aiDecision = 'keeperFinish'
      actions.shoot(p, { x: best, y: dir * 0.4 }, toGoal < 6 ? 0.3 : 0.4)
      p.aiBreakawayCorner = 0
      return true
    }
  }
  // Round him: a sharp cut across, still going at goal; drag: across the face of goal.
  const side = p.aiBreakawayCorner || 1
  const forward = p.aiDecision === 'roundKeeper' ? 0.7 : 0.35
  const wantX = clamp(p.pos.x + side * 3, -F.maxX, F.maxX)
  const lateral = wantX === p.pos.x ? 0 : Math.sign(wantX - p.pos.x)
  if (lateral === 0) return false
  const h = normalize({ x: lateral, y: dir * forward })
  p.moveIntent = { x: h.x, y: h.y }
  p.sprint = false
  return true
}

/** The chance of taking on the human in his own half is scaled by this. */
export const CHALLENGE_VS_HUMAN_DEEP = 0.5

/**
 * Start a 1v1 dribble challenge: one defender close in front, no cover behind him, and the carrier
 * is not the last man. Better dribblers try it more often. On the wing he either cuts inside or goes
 * down the line; in the middle he goes past on the side away from the defender.
 */
function startChallenge(
  state: MatchState,
  p: PlayerState,
  defender: PlayerState | null,
  rng: SeededRandom,
  /** Isolation: the team cleared the space for it, so he goes (no chance roll). */
  force = false,
  /** The man on his back: he spins off him (no facing needed; the man may be right on him). */
  turn = false,
): boolean {
  if (!defender || defender.role === 'GK' || isLastMan(state, p)) return false
  const dir = state.teams[p.team].attackDir
  // (In the attacking half he goes at his man more readily: the user, 2026-12-07, more 1v1s.)
  const attackingHalf = !state.drill && p.pos.y * dir > 0
  // Only facing the way he attacks (never from a standing start with his back or side to it), unless
  // he spins off the man on his back.
  if (!turn && facingUp(state, p) < 0.35) return false
  if (p.pos.y * dir < -8) return false // not deep in his own half
  const ahead = (defender.pos.y - p.pos.y) * dir
  const lateral = defender.pos.x - p.pos.x
  if (ahead < (turn ? 0 : 0.4) || ahead > 4.5 || Math.abs(lateral) > 2.5) return false
  // Cover: another defender just behind the first one closes the gap.
  const beyond = { x: defender.pos.x, y: defender.pos.y + dir * 2.5 }
  const coverR = attackingHalf ? 2 : 3
  for (const o of state.players)
    if (o.team !== p.team && o.id !== defender.id && o.role !== 'GK' && dist(o.pos, beyond) < coverR)
      return false
  // One decision per possession (the first time a defender stands in front of him).
  if (p.aiChallengeTimer < 0 && !force) return false
  const a = p.profile.attributes
  // (In his own half against the human half as often: he won most of those and the ball was lost in
  // front of our goal, the user 2026-12-12.)
  const vsHumanDeep = !attackingHalf && !turn && defender.id === state.controlledId && !state.drill
  const chance = attackingHalf ? attr(a.dribbling, 0.4, 0.8) : attr(a.dribbling, 0.22, 0.6)
  if (!force && !rng.chance(chance * (vsHumanDeep ? CHALLENGE_VS_HUMAN_DEEP : 1))) {
    p.aiChallengeTimer = -1
    return false
  }
  const edge = COURT.halfWidth - 1.6
  let side: number
  if (Math.abs(p.pos.x) > 5) {
    // Wing: cut inside, or down the line when there is room.
    const lineSide = Math.sign(p.pos.x)
    side = Math.abs(p.pos.x) < edge && rng.chance(0.5) ? lineSide : -lineSide
  } else {
    side = Math.abs(lateral) > 0.3 ? -Math.sign(lateral) : rng.chance(0.5) ? 1 : -1
  }
  p.aiChallengeSide = side
  p.aiChallengeTimer = attr(a.agility, 1.0, 1.4)
  // (The spin is begun at once: not dropped next tick for not facing up yet.)
  if (turn) p.aiState = 'challenge'
  return true
}

/** Steer the challenge; returns false once it is over (defender beaten or no longer in the way). */
function challengeBehaviour(state: MatchState, p: PlayerState, defender: PlayerState | null): boolean {
  if (!defender) return false
  const dir = state.teams[p.team].attackDir
  const ahead = (defender.pos.y - p.pos.y) * dir
  if (ahead < -0.8 || dist(defender.pos, p.pos) > 5) return false // beaten / gone
  // Do not run out of the court.
  if (Math.abs(p.pos.x) > COURT.halfWidth - 0.9 && Math.sign(p.pos.x) === p.aiChallengeSide)
    p.aiChallengeSide = -p.aiChallengeSide
  // Sideways burst while the defender is in front, then turn upfield past him.
  const sideWeight = ahead > 0 ? 1.15 : 0.5
  const m = keepInCourt(p.pos, normalize({ x: p.aiChallengeSide * sideWeight, y: dir }))
  p.moveIntent = { x: m.x, y: m.y }
  p.sprint = true
  p.sole = false
  p.aiState = 'challenge'
  return true
}

/** He has just come out of the 4-0 (wing lift, wall pass, run from behind). */
const afterExit = (state: MatchState, p: PlayerState): boolean => {
  const last = state.rotationTeam[p.team].last
  return (
    state.teams[p.team].tactics.formation === '4-0' &&
    last !== null &&
    (last.kind === 'wingLift' || last.kind === 'wallPass' || last.kind === 'overlap')
  )
}

/** Lab drill: the team's move was completed in the last 6 s, or he is a runner of the move in progress. */
function drillMoveDone(state: MatchState, p: PlayerState): boolean {
  const rt = state.rotationTeam[p.team]
  // (Completed, or its time ran out while the ball went to the runner — not a lost ball.)
  if (rt.last && rt.last.reason !== 'possessionLost' && state.time - rt.last.time < 6) return true
  return (
    state.rotation[p.team]?.moves.some((m) => m.id === p.id && (m.job === 'run' || m.job === 'post')) ?? false
  )
}
