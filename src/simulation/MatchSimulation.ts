/**
 * Authoritative match simulation. Fixed 60 Hz step, seeded randomness, no dependency on Three.js,
 * React, the DOM, the camera or the renderer — it runs headless in tests.
 *
 * Update order per tick:
 *  1. apply queued human commands      6. ball control / steals
 *  2. phase + restart handling         7. ball physics (substepped, with player contacts)
 *  3. AI decisions + steering          8. goal / out-of-play detection
 *  4. action timers                    9. possession + switching
 *  5. player movement + collisions    10. emit events
 */
import { angleDiff, attr, clamp, rateToChance } from '../core/math/scalar'
import { SeededRandom, deriveSeed } from '../core/random/SeededRandom'
import {
  add,
  addScaled,
  angleOf,
  clampLen,
  dist,
  fromAngle,
  len,
  normalize,
  sub,
  type Vec2,
} from '../core/math/vec2'
import {
  assistControlledPlayer,
  outsideClearanceArea,
  quickestToBall,
  updateAI,
  type AIActions,
} from '../ai/BasicAI'
import { kickoffAnchor, kickoffRole, kickoffWay } from '../ai/common'
import { walkTo } from '../ai/movement'
import { meetBall } from '../ai/passing'
import { baseAnchor } from '../ai/positioning/Formation'
import { emptyRotationStats, emptyRotationTeam } from '../ai/team/rotations'
import { coachCommands, newCoach, type CoachState } from '../ai/team/coach'
import { DEFAULT_TACTICS, mergeTactics, type TeamTactics } from './Tactics'
import { checkOutOfPlay, isGoal, stepBall } from '../physics/BallPhysics'
import { chooseReceiver, lobVelocity, planPass } from '../physics/PassingPhysics'
import {
  estimateTimeToReach,
  playerRadius,
  resolveGoalCollisions,
  resolvePlayerCollisions,
  routeAroundGoals,
  updatePlayerMovement,
  pinnedTurnFactor,
  turningAgainst,
  maxSpeedFor,
} from '../physics/PlayerPhysics'
import { planShot } from '../physics/ShootingPhysics'
import { generatePlayer } from '../data/playerGenerator'
import { applyRosterPlayer, localRoster, pickBench, pickStartingFive } from '../data/localRosters'
import {
  BENCH_NUMBERS,
  BENCH_ROLES,
  STARTING_NUMBERS,
  STARTING_ROLES,
  type TeamDefinition,
} from '../data/teams'
import { GAME_RULES } from '../rules/RulesEdition'
import type { Command, ShotKind } from './Commands'
import { DIFFICULTY, type Difficulty } from './Difficulty'
import type { MatchEvent } from './Events'
import { onCourt } from './MatchState'
import type {
  BallState,
  BenchPlayer,
  CardKind,
  MatchState,
  PenaltyKind,
  PlayerProfile,
  PlayerState,
  PlayerMatchStats,
  RestartInfo,
  RestartType,
  ShortHanded,
  TeamId,
} from './MatchState'
import {
  BALL,
  CONTROL,
  COURT,
  BREAK,
  DT,
  HANDS,
  KEEPER_SAFETY,
  FOUL,
  HUMAN_PRESS,
  humanSurfing,
  SPRINT_TURN,
  TOUCH,
  TIRED_PLAY,
  tiredFactor,
  BREAKAWAY,
  KEEPER_HANDOVER,
  KEEPER_STALE_STICK,
  HUMAN_SPRINT_COST,
  pokeReach,
  PASS,
  CARDS,
  AIR_TOUCH,
  CHIP,
  FALL,
  STAMINA,
  SUBSTITUTION,
  SHIFT,
  POKE,
  LIVELY_BALL,
  PHYSICAL,
  fatigue,
  TIRED,
  isRed,
  MARKED_PASS,
  LOOSE_BALL,
  PLAYER,
  POST_X,
  SIDE_SHOT,
  KEEPER_NARROW,
  PENALTY_KICK,
  RESTART,
  SCREEN,
  SWITCHING,
  RUN_UP,
  THROW,
  AFTERTOUCH,
  DIRECTED_RUN,
  EXPERIMENT,
} from './SimulationConfig'
import { keeperSweeping } from '../ai/player/goalkeeper'
import { CALLED_RUN, calledRunActive, calledRunTarget, pickCalledRunner } from '../ai/player/calledRun'
import { DEFAULT_CONTROL_OPTIONS, type ControlOptions } from './ControlOptions'
import { DEFAULT_RULES, OFFICIAL_HALF, emptyStats, type MatchRules } from './MatchRules'
import {
  clampRestartAim,
  dfksafSpot,
  kickLegalSpot,
  kickPositionLegal,
  markSpot,
  penaltyKeeperSpot,
  restartInward,
  restartRingSpot,
  restartTakerSpot,
} from './RestartGeometry'

export interface MatchSetup {
  seed: number
  home: TeamDefinition
  away: TeamDefinition
  /** Team controlled by the local human player, or null for AI vs AI. */
  humanTeam: TeamId | null
  /** Player-adjustable control options (defaults: DEFAULT_CONTROL_OPTIONS). */
  control?: Partial<ControlOptions>
  /** Match format (defaults: DEFAULT_RULES). */
  rules?: Partial<MatchRules>
  /** Strength of the computer opponent (default normal). */
  difficulty?: Difficulty
  /** Tactics per team [home, away] (defaults: the team's own style, else DEFAULT_TACTICS). */
  tactics?: [Partial<TeamTactics>?, Partial<TeamTactics>?]
  /**
   * Coach mode (M8): the user coaches this team from the bench (its players are all AI): the computer
   * coach never changes its tactics, and makes its substitutions only with `autoSubs` (the assistant).
   */
  coachTeam?: { team: TeamId; autoSubs: boolean }
  /**
   * Career (M9): each team's own players [home, away]: the five starters in `STARTING_ROLES` order,
   * then the bench in `BENCH_ROLES` order. They replace the generated players; every random stream is
   * drawn as before, so a match without squads is unchanged.
   */
  squads?: [(readonly PlayerProfile[])?, (readonly PlayerProfile[])?]
}

/** A career player put in a generated player's place (his id and the slot's role stay). */
function applySquadPlayer(profile: PlayerProfile, own: PlayerProfile | undefined): void {
  if (!own) return
  const { id, position } = profile
  Object.assign(profile, own, { id, position, attributes: { ...own.attributes } })
}

export class MatchSimulation implements AIActions {
  readonly state: MatchState
  private readonly rng: SeededRandom
  private events: MatchEvent[] = []
  /** Team whose shot is in flight (for shots on target), else null. */
  private shotInFlight: TeamId | null = null
  /** The person who struck the shot in flight (player statistics). */
  private shotBy: number | null = null
  /** The clock at the last tick, for playing time. */
  private lastClock: number | null = null
  /** The human's direction keys this tick (null: none held), as given, before anything moves him. */
  private humanDir: Vec2 | null = null
  /** The kind of the human's shot asked for, kept until his next shot goes (buffered shots too). */
  private shotKind: ShotKind | null = null
  /** The human's own shot that the stick can still bend (X1.8 aftertouch), until `until` s. */
  private aftertouch: { playerId: number; until: number } | null = null
  /** The human steers with the sprint button held this tick (not the AI running him to a pass). */
  private humanSprintHeld = false
  /** The human's own touch asked for (X1.5, `Touch`), waiting for the ball to be in reach. */
  private flick: { dir: Vec2; ttl: number } | null = null
  /** After his own touch the automatic touches wait this long (s, `TOUCH.flickHold`). */
  private flickHold = 0
  /** The human's sharp turn at a sprint being made: which way, and whether the ball comes with him. */
  private sprintCut: { dir: number; ok: boolean } | null = null
  private sprintCutAt = -Infinity
  /** A pass to our keeper: control goes to him shortly before the ball does (`KEEPER_HANDOVER`). */
  private keeperHandover: { id: number; since: number } | null = null
  /** The direction the stick was held in when our keeper was given (ignored until let go, `KEEPER_STALE_STICK`). */
  private staleStick: Vec2 | null = null
  /** Physical play: when each pair of opponents (key i * 64 + j) was last in contact (s). */
  private contactSeen = new Map<number, number>()
  /** ...and how long a defender has been holding the carrier (s). */
  private holdTimes = new Map<number, number>()

  constructor(setup: MatchSetup) {
    this.rng = new SeededRandom(deriveSeed(setup.seed, 'match'))
    this.state = createInitialState(setup)
    this.setupKickoff(this.state.firstKickoffTeam)
  }

  /**
   * Kick-off at the start of a half: players are placed in kick-off formation. This happens only at
   * the match start and during the half-time break, never during play.
   */
  private setupKickoff(team: TeamId): void {
    this.beginRestart('kickoff', team, { x: 0, y: 0 })
    for (const p of this.state.players) {
      p.pos = baseAnchor(
        p.role,
        p.team === team ? 'kickoffOwn' : 'kickoffOpp',
        this.state.teams[p.team].attackDir,
      )
      p.vel = { x: 0, y: 0 }
      p.facing = this.state.teams[p.team].attackDir === 1 ? Math.PI / 2 : -Math.PI / 2
      p.aiTarget = { ...p.pos }
      p.action = 'none'
    }
    const taker = this.state.players[this.state.restart!.takerId]!
    taker.pos = { x: 0, y: -this.state.teams[team].attackDir * 0.35 }
  }

  /** Events emitted since the last drain. */
  drainEvents(): MatchEvent[] {
    const e = this.events
    this.events = []
    return e
  }

  player(id: number): PlayerState {
    return this.state.players[id]!
  }

  step(commands: readonly Command[] = []): void {
    const s = this.state
    s.tick++
    s.time += DT
    if (s.phase === 'play') {
      s.playingTime += DT
      // How long the carrier has stood still with the ball (the press goes in on a man who does nothing).
      const o = s.ball.ownerId !== null ? s.players[s.ball.ownerId]! : null
      const still = o !== null && len(o.vel) < HUMAN_PRESS.stillSpeed
      s.carrierStill = still
        ? { id: o.id, t: s.carrierStill.id === o.id ? s.carrierStill.t + DT : 0 }
        : { id: null, t: 0 }
      const h = o !== null && o.id === s.controlledId ? o : null
      // (The computer's carrier counts his own time on the ball; the human's is counted here, so the
      // teammates' runs off him start as off a computer carrier.)
      if (h) h.aiHoldTimer += DT
      if (h) {
        const same = s.humanCarry.id === h.id
        const across = h.sprint && len(h.vel) > 3 && Math.abs(h.vel.x) > Math.abs(h.vel.y)
        const sprint = same ? s.humanCarry.sprint : 0
        // Turning sharply with the sprint held (not on the sole): the excess turn, a half turn = 1.
        const turnRate = same ? Math.abs(angleDiff(s.humanCarry.facing, h.facing)) / DT : 0
        const turned =
          !h.sole && !s.drill
            ? ((Math.max(0, turnRate - SPRINT_TURN.rate) * DT) / Math.PI) * (h.sprint ? 1 : SPRINT_TURN.walk)
            : 0
        const wasSprinting = same && s.humanCarry.sprinting
        s.humanCarry = {
          sprinting: h.sprint && !h.sole,
          sprintFor: h.sprint && !h.sole && wasSprinting ? s.humanCarry.sprintFor + DT : 0,
          id: h.id,
          sole: h.sole && same ? s.humanCarry.sole + DT : 0,
          sprint: across ? sprint + DT : Math.max(0, sprint - DT * 0.5),
          turns: same ? s.humanCarry.turns * Math.exp(-DT / SPRINT_TURN.decay) + turned : 0,
          facing: h.facing,
          turning: turned > 0,
          // Where he is heading at pace: his run, followed with a lag (`SPRINT_TURN.breakLag` s); slower
          // than `breakFrom` m/s, where he is pushing the stick (a turn from a jog is free).
          ref:
            same && !h.sole && len(h.vel) >= SPRINT_TURN.breakFrom
              ? s.humanCarry.ref +
                angleDiff(s.humanCarry.ref, angleOf(h.vel)) * (1 - Math.exp(-DT / SPRINT_TURN.breakLag))
              : len(h.moveIntent) > 0.3
                ? angleOf(h.moveIntent)
                : h.facing,
        }
      } else
        s.humanCarry = {
          id: null,
          sole: 0,
          sprint: 0,
          turns: 0,
          facing: 0,
          turning: false,
          ref: 0,
          sprinting: false,
          sprintFor: 0,
        }
      if (s.possessionTeam !== null) s.stats[s.possessionTeam].possessionTicks++
      this.updateShortHanded()
    }
    if (s.phase === 'fulltime') {
      // Match over: the players walk off (see BREAK), nothing else happens.
      s.phaseTimer += DT
      this.walkOff()
      this.updateBall()
      return
    }
    // (The computer coaches give the same commands as the human: substitutions, tactics.)
    this.applyTeamCommands([...commands, ...coachCommands(s)])
    if (this.updateClock()) return
    s.switchCooldown = Math.max(0, s.switchCooldown - DT)
    s.autoSwitchCooldown = Math.max(0, s.autoSwitchCooldown - DT)
    s.autoSwitchHold = Math.max(0, s.autoSwitchHold - DT)

    this.applyCommands(commands)
    this.updateAftertouch()
    this.updatePhase()
    this.updateBreakaway()
    this.updateKeeperHandover()
    this.releaseKeeper()
    this.switchToLooseBall()
    this.updateNearestDefenderSwitch()
    this.updateLooseBall()
    this.switchToBallContest()
    this.updateSubstitutions()
    updateAI(s, this, this.rng, DT)
    this.walkOffSubstituted()
    if (s.controlledId !== null) assistControlledPlayer(s, this.player(s.controlledId))
    this.lockSetPieceTaker()
    this.updateActions()

    const kickoff = s.phase === 'restart' && s.restart?.type === 'kickoff'
    const prev = kickoff ? s.players.map((p) => ({ x: p.pos.x, y: p.pos.y })) : null
    const holder = s.ball.inHands && s.ball.ownerId !== null ? this.player(s.ball.ownerId) : null
    const holderPrev = holder ? { ...holder.pos } : null
    for (const p of s.players) {
      const owns = s.ball.ownerId === p.id
      // (A man tight on the carrier's back slows his turn with the ball. Not against the Lab drill's
      // passive defence, which never takes the ball either.)
      const pinned = owns && s.phase === 'play' && !s.drill ? pinnedTurnFactor(p, s.players) : 1
      const turningIn = pinned < 1 && s.players.some((o) => turningAgainst(p, o))
      // (A computer player meeting a ground pass of his team's attacks it: quicker turn and start.)
      const receiving =
        s.phase === 'play' &&
        !s.drill &&
        p.role !== 'GK' &&
        s.ball.mode === 'free' &&
        s.ball.intendedReceiverId === p.id &&
        s.ball.lastTouchTeam === p.team &&
        !s.ball.isShot
      updatePlayerMovement(p, owns, DT, p.id === s.controlledId, pinned, turningIn, receiving)
    }
    resolvePlayerCollisions(s.players)
    this.updatePhysicalContacts()
    this.updateStamina()
    this.updatePlayingTime()
    resolveGoalCollisions(s.players)
    if (prev) this.enforceKickoffPositions(prev)
    this.enforceRestartDistance()
    // The ball may be carried in the hands only inside the own penalty area.
    if (holder && holderPrev && !this.inOwnPenaltyArea(holder, holder.pos)) {
      holder.pos = holderPrev
      holder.vel = { x: 0, y: 0 }
    }

    this.parkSentOff()
    this.updateBallControl()
    this.updateBall()
    this.updateClearance()
    s.rngState = this.rng.state
  }

  // ---------------------------------------------------------------- commands

  /** Settings, tactics and substitutions: taken in every phase (half-time too). */
  private applyTeamCommands(commands: readonly Command[]): void {
    const s = this.state
    for (const c of commands) {
      if (c.type === 'SetControlOptions') s.control = { ...s.control, ...c.options }
      if (c.type === 'SetTactics') s.teams[c.team].tactics = mergeTactics(s.teams[c.team].tactics, c.tactics)
      if (c.type === 'Substitute') this.orderSubstitution(c.team, c.outId, c.inProfileId)
    }
  }

  /**
   * Aftertouch (X1.8): for `AFTERTOUCH.window` s after the human's own shot, the stick across the
   * ball's flight curls it that way, and pulled back against it keeps a lifted shot down. Ends once
   * anybody touches it.
   */
  private updateAftertouch(): void {
    const at = this.aftertouch
    if (!at) return
    const s = this.state
    const b = s.ball
    if (
      s.time > at.until ||
      s.phase !== 'play' ||
      !b.isShot ||
      b.ownerId !== null ||
      b.lastTouchId !== at.playerId
    ) {
      this.aftertouch = null
      return
    }
    const stick = this.humanDir
    const speed = len(b.vel)
    if (!stick || speed < 1) return
    const n = len(stick)
    const along = (stick.x * b.vel.x + stick.y * b.vel.y) / (n * speed)
    // (Positive spin curls it to the left of its travel.)
    const left = (-b.vel.y * stick.x + b.vel.x * stick.y) / (n * speed)
    if (Math.abs(left) > AFTERTOUCH.deadZone)
      b.spin = clamp(
        b.spin + Math.sign(left) * AFTERTOUCH.curlRate * DT,
        -AFTERTOUCH.curlMax,
        AFTERTOUCH.curlMax,
      )
    if (along < -AFTERTOUCH.dipFrom && b.z > 0.2 && b.vz > -AFTERTOUCH.dipMax)
      b.vz = Math.max(-AFTERTOUCH.dipMax, b.vz - AFTERTOUCH.dipRate * DT)
  }

  private applyCommands(commands: readonly Command[]): void {
    const s = this.state
    this.humanDir = null
    this.humanSprintHeld = false
    this.flickHold = Math.max(0, this.flickHold - DT)
    if (this.flick && (this.flick.ttl -= DT) <= 0) this.flick = null
    if (s.controlledId === null) return
    const p = this.player(s.controlledId)
    // Human intent is rebuilt from this tick's commands only (no stale movement).
    p.moveIntent = { x: 0, y: 0 }
    p.sprint = false
    p.sole = false
    p.faceTarget = null
    for (const c of commands) {
      switch (c.type) {
        case 'Move':
          if (len(c.dir) > 0.15) this.humanDir = c.dir
          if (c.sprint && !c.aimOnly && len(c.dir) > 0.15) this.humanSprintHeld = true
          if (c.aimOnly) {
            // Aiming: stand still and turn towards the stick direction.
            if (len(c.dir) > 0.1) p.faceTarget = addScaled(p.pos, c.dir, 3)
            break
          }
          // (Our keeper just given: the stick still held from the pass is ignored until it is let go or
          // turned well away, the user 2026-12-16: held towards the goal it walked him, or dribbled the
          // ball he had just got, into his own net.)
          if (this.staleStick && p.role === 'GK') {
            const held = len(c.dir) > 0.3
            if (held && Math.abs(angleDiff(angleOf(c.dir), angleOf(this.staleStick))) < KEEPER_STALE_STICK) {
              p.moveIntent = { x: 0, y: 0 }
              p.sprint = false
              p.sole = c.sole
              break
            }
            this.staleStick = null
          }
          p.moveIntent = this.keeperSafeMove(p, c.dir)
          p.sprint = c.sprint
          p.sole = c.sole
          p.sprintAmount = c.sprintAmount ?? 1
          p.soleAmount = c.soleAmount ?? 1
          p.faceTarget = c.sole && s.ball.ownerId !== p.id ? s.ball.pos : null
          // Shielding: holding the ball with the sole and no direction, turn the back to the nearest
          // opponent so the body is between him and the ball.
          if (c.sole && s.ball.ownerId === p.id && len(c.dir) < 0.15) p.faceTarget = this.shieldFacing(p)
          break
        case 'Throw':
          if (s.ball.ownerId === p.id && s.ball.inHands)
            this.throwBall(p, this.keeperSafeAim(p, c.dir), c.power)
          else if (s.ball.ownerId === p.id) this.pass(p, this.keeperSafeAim(p, c.dir), false, null)
          break
        case 'Pass':
          if (s.ball.ownerId === p.id && !this.atFeet(p)) p.buffered = this.kickBuffer(c, 'pass')
          else if (s.ball.ownerId === p.id) {
            const dir = this.keeperSafeAim(p, c.dir)
            const gk = this.passToOwnKeeper(p, dir, c.power)
            if (gk) this.pass(p, dir, false, gk, c.power)
            else if (c.chip) this.chip(p, dir, c.power ?? 0)
            else this.pass(p, dir, c.through, null, c.power)
            if (c.run) this.passAndRun(p)
          } else if (this.shouldBuffer(p))
            p.buffered = {
              kind: 'pass',
              through: c.through,
              dir: c.dir,
              ttl: CONTROL.inputBufferTime,
              ...(c.power !== undefined ? { power: c.power } : {}),
              ...(c.chip ? { chip: true } : {}),
              ...(c.run ? { run: true } : {}),
            }
          else this.tackle(p)
          break
        case 'Shoot':
          this.shotKind = EXPERIMENT.shotTypes ? (c.kind ?? null) : null
          if (s.ball.ownerId === p.id && !this.atFeet(p)) p.buffered = this.kickBuffer(c, 'shot')
          else if (s.ball.ownerId === p.id) this.shoot(p, this.keeperSafeAim(p, c.dir), c.power)
          else if (this.shouldBuffer(p))
            p.buffered = { kind: 'shot', power: c.power, dir: c.dir, ttl: CONTROL.inputBufferTime }
          break
        case 'Tackle':
          if (s.ball.ownerId !== p.id) this.tackle(p)
          break
        case 'SwitchPlayer':
          this.manualSwitch(c.dir)
          break
        case 'Touch':
          if (s.ball.ownerId === p.id && s.phase === 'play' && !s.ball.inHands)
            this.flick = { dir: c.dir, ttl: TOUCH.flickBuffer }
          break
        case 'CallRun':
          if (s.ball.ownerId === p.id && s.phase === 'play') this.callRun(p, c.dir)
          break
        case 'SetControlOptions':
        case 'SetTactics':
          break
      }
    }
  }

  /**
   * Give-and-go: the human passed with the run button held, so the passer goes up the court in a run in
   * behind (the called run's target and time); the AI keeps him on it once control has gone to the receiver.
   */
  private passAndRun(p: PlayerState): void {
    const s = this.state
    if (s.ball.ownerId === p.id || p.role === 'GK' || s.phase !== 'play') return
    const target = calledRunTarget(s, p, p)
    if ((target.y - p.pos.y) * s.teams[p.team].attackDir < 2) return
    p.aiState = 'run'
    p.aiRunTarget = target
    p.aiRunTimer = CALLED_RUN.time
    p.aiRunCooldown = Math.max(p.aiRunCooldown, 9)
    p.aiTarget = target
    s.calledRun = { id: p.id, until: s.time + CALLED_RUN.time }
    this.emit({ type: 'RunCalled', tick: s.tick, playerId: p.id })
  }

  /** The human on the ball calls the best-placed teammate into a run in behind (calledRun.ts). */
  private callRun(p: PlayerState, dir?: Vec2): void {
    const s = this.state
    // (Pointing a run already called re-aims that runner.)
    const on = s.calledRun ? this.player(s.calledRun.id) : null
    const pick =
      dir && on && calledRunActive(s, on) ? { player: on, target: on.aiRunTarget } : pickCalledRunner(s, p)
    if (!pick) return
    const r = pick.player
    // A directed run (X1.8): `DIRECTED_RUN.length` m the way the right stick pointed, kept on the court.
    if (dir && EXPERIMENT.directedRuns && len(dir) > 0.2) {
      const to = addScaled(r.pos, normalize(dir), DIRECTED_RUN.length)
      pick.target = {
        x: clamp(to.x, -COURT.halfWidth + DIRECTED_RUN.margin, COURT.halfWidth - DIRECTED_RUN.margin),
        y: clamp(to.y, -COURT.halfLength + DIRECTED_RUN.margin, COURT.halfLength - DIRECTED_RUN.margin),
      }
    }
    r.aiState = 'run'
    r.aiRunTarget = pick.target
    r.aiRunTimer = CALLED_RUN.time
    r.aiRunCooldown = Math.max(r.aiRunCooldown, 9)
    r.aiTarget = pick.target
    s.calledRun = { id: r.id, until: s.time + CALLED_RUN.time }
    this.emit({ type: 'RunCalled', tick: s.tick, playerId: r.id })
  }

  /** His own ball within kicking reach (open play; at a restart it is at his feet by placement). */
  private atFeet(p: PlayerState): boolean {
    const s = this.state
    return s.phase !== 'play' || s.drill || dist(s.ball.pos, p.pos) <= CONTROL.kickReach
  }

  /** A pass or shot pressed while his touch is still running ahead: kept `TOUCH.kickBuffer` s. */
  private kickBuffer(c: Command, kind: 'pass' | 'shot'): PlayerState['buffered'] {
    if (c.type === 'Shoot') return { kind: 'shot', power: c.power, dir: c.dir, ttl: TOUCH.kickBuffer }
    if (c.type !== 'Pass' || kind !== 'pass') return null
    return {
      kind: 'pass',
      through: c.through,
      dir: c.dir,
      ttl: TOUCH.kickBuffer,
      ...(c.power !== undefined ? { power: c.power } : {}),
      ...(c.chip ? { chip: true } : {}),
      ...(c.run ? { run: true } : {}),
    }
  }

  /** Buffer an action (one-touch play) when the ball is arriving or loose nearby. */
  private shouldBuffer(p: PlayerState): boolean {
    const b = this.state.ball
    if (this.state.phase !== 'play') return false
    if (b.mode !== 'free') return false
    return b.intendedReceiverId === p.id || dist(b.pos, p.pos) < 2.2
  }

  // ---------------------------------------------------------------- actions (also used by AI)

  pass(
    p: PlayerState,
    dir: Vec2,
    through: boolean,
    receiver: PlayerState | null,
    power?: number,
    arrival?: number,
  ): void {
    const s = this.state
    if (s.ball.ownerId !== p.id) return
    // Passing assistance applies to the human player only; the AI always passes assisted.
    const human = p.id === s.controlledId && p.team === s.humanTeam
    const assist = human ? s.control.passAssist : 'assisted'
    const firm = arrival ?? (human && !through && power === undefined ? PASS.humanArrivalSpeed : undefined)
    const plan = planPass(s, p, dir, through, this.rng, receiver, assist, power, firm)
    this.kick(p, plan.velocity, 0, 0, 'pass')
    // (Any pass on the human's side, also a computer teammate's to him: a man tight on the receiver's
    // shoulder must not win every such ball.)
    if (p.team === s.humanTeam && plan.receiverId !== null)
      s.ball.duel = this.markedPass(p, this.player(plan.receiverId), plan.target)
    s.ball.intendedReceiverId = plan.receiverId
    s.ball.isShot = false
    this.emit({ type: 'PassStarted', tick: s.tick, playerId: p.id, receiverId: plan.receiverId, through })
    // Assisted switching: control follows the pass on the human team. A pass to our keeper, also a
    // computer team-mate's, gives him shortly before it gets there (`KEEPER_HANDOVER`): he gets the
    // ball anyway and the player can bring him out to it (the user, 2026-12-16, X1 branch; before,
    // keepers stayed AI-controlled until it came; given at the kick, the stick still held from the pass
    // walked him off his line into an own goal).
    const toKeeper = plan.receiverId !== null && this.player(plan.receiverId).role === 'GK'
    if (toKeeper && p.team === s.humanTeam) {
      this.keeperHandover = { id: plan.receiverId!, since: s.time }
    } else if (plan.receiverId !== null && p.team === s.humanTeam && p.id === s.controlledId) {
      this.setControlled(plan.receiverId)
    } else if (s.humanTeam !== null && p.team !== s.humanTeam && s.control.defensiveSwitch === 'assisted') {
      this.assistDefensiveSwitch(plan.target)
    }
  }

  /**
   * A pass on the human's side to a man whose marker (within 2 m, also at his shoulder) stands in the
   * ball's way to where it is played (his feet or the space ahead of him): the marker usually gets
   * there first, but now and then the receiver beats him to it. Any other pass: null.
   */
  private markedPass(p: PlayerState, t: PlayerState, target: Vec2): BallState['duel'] {
    if (t.role === 'GK') return null
    const way = normalize(sub(target, p.pos))
    const d = Math.max(dist(t.pos, p.pos), dist(target, p.pos))
    let marker: PlayerState | null = null
    for (const o of this.state.players) {
      if (o.team === p.team || o.role === 'GK' || dist(o.pos, t.pos) > MARKED_PASS.distance) continue
      const rel = sub(o.pos, p.pos)
      const along = rel.x * way.x + rel.y * way.y
      const lat = Math.abs(rel.x * -way.y + rel.y * way.x)
      // (Behind the receiver he is no nearer to the ball: the receiver takes it as always.)
      if (along < 1 || along > d - 0.2 || lat > MARKED_PASS.lane) continue
      if (!marker || dist(o.pos, t.pos) < dist(marker.pos, t.pos)) marker = o
    }
    if (!marker) return null
    return {
      receiverId: t.id,
      defenderId: marker.id,
      receiverWins: this.rng.chance(MARKED_PASS.receiverWins),
    }
  }

  /** A lobbed shot over a keeper off his line: dinked up, coming down just before the goal line. */
  lobShot(p: PlayerState, target: Vec2, apex: number): void {
    const s = this.state
    if (s.ball.ownerId !== p.id) return
    const v = lobVelocity(s.ball.pos, target, apex, 0.95)
    const err = this.rng.gaussian() * attr(p.profile.attributes.finishing, CHIP.error[0], CHIP.error[1])
    const h = fromAngle(Math.atan2(v.y, v.x) + err, Math.hypot(v.x, v.y))
    const keeper = s.players.find((q) => q.team !== p.team && q.role === 'GK')
    s.ball.shotLongRange = false
    s.ball.shotScreen = 0
    if (keeper) {
      keeper.shotStartX = keeper.pos.x
      keeper.shotStartOut = Math.abs(keeper.pos.y + s.teams[keeper.team].attackDir * COURT.halfLength)
    }
    this.kick(p, h, v.vz, 0, 'shot')
    s.ball.isShot = true
    s.ball.shotPlaced = false
    s.ball.intendedReceiverId = null
    s.lastShot = { playerId: p.id, team: p.team, time: s.time }
    this.emit({ type: 'ShotTaken', tick: s.tick, playerId: p.id, team: p.team, speed: Math.hypot(h.x, h.y) })
  }

  /** Keeper's arced throw from the hands to a teammate, landing short of him (AI distribution). */
  lobThrow(p: PlayerState, receiver: PlayerState, apex: number): void {
    const s = this.state
    if (s.ball.ownerId !== p.id || !s.ball.inHands) return
    const target = addScaled(receiver.pos, receiver.vel, 0.5)
    const v = lobVelocity(s.ball.pos, target, apex, 0.85, THROW.releaseHeight)
    const err = this.rng.gaussian() * attr(p.profile.attributes.throwing, THROW.error[0], THROW.error[1])
    const h = fromAngle(Math.atan2(v.y, v.x) + err, Math.hypot(v.x, v.y))
    this.kick(p, h, v.vz, 0, 'pass')
    s.ball.intendedReceiverId = receiver.id
    s.ball.landing = addScaled(s.ball.pos, normalize(h), dist(s.ball.pos, target) * 0.85)
    s.ball.isShot = false
    this.emit({ type: 'KeeperThrow', tick: s.tick, playerId: p.id, power: 1, receiverId: receiver.id })
    this.emit({ type: 'PassStarted', tick: s.tick, playerId: p.id, receiverId: receiver.id, through: false })
  }

  /** A ball lifted over the defence into a teammate's run (AI): it comes down at `target`. */
  loft(p: PlayerState, receiver: PlayerState, target: Vec2, apex: number): void {
    const s = this.state
    if (s.ball.ownerId !== p.id || s.ball.inHands) return
    const v = lobVelocity(s.ball.pos, target, apex, 0.92)
    const err = this.rng.gaussian() * attr(p.profile.attributes.passing, CHIP.error[0], CHIP.error[1])
    const h = fromAngle(Math.atan2(v.y, v.x) + err, Math.hypot(v.x, v.y))
    this.kick(p, h, v.vz, 0, 'pass')
    s.ball.intendedReceiverId = receiver.id
    s.ball.landing = addScaled(s.ball.pos, normalize(h), dist(s.ball.pos, target) * 0.92)
    s.ball.isShot = false
    this.emit({ type: 'PassStarted', tick: s.tick, playerId: p.id, receiverId: receiver.id, through: true })
  }

  /**
   * Chip: a lofted ball over the opponents. `power` (how long the chip key was held) sets the height
   * and the length — a tap just over a leg a few metres away, a full press up to about halfway from
   * the own end. With assistance a teammate in that direction at about that range is the target (it
   * lands short of him so he takes it in his stride); otherwise it goes along the input.
   */
  chip(p: PlayerState, dir: Vec2, power: number): void {
    const s = this.state
    if (s.ball.ownerId !== p.id) return
    const pw = clamp(power, 0, 1)
    const human = p.id === s.controlledId && p.team === s.humanTeam
    const assist = human ? s.control.passAssist : 'assisted'
    const aim = len(dir) > 0.2 ? normalize(dir) : fromAngle(p.facing)
    let length = CHIP.minDistance + (CHIP.maxDistance - CHIP.minDistance) * pw
    let receiver: PlayerState | null = null
    if (assist !== 'manual') {
      const cone = assist === 'semi' ? PASS.semiAssistConeCos : PASS.assistConeCos
      let best = Infinity
      for (const t of s.players) {
        if (t.team !== p.team || t.id === p.id || t.role === 'GK' || t.offCourt) continue
        const to = sub(t.pos, s.ball.pos)
        const d = len(to)
        if (d < 2.5 || d > CHIP.maxDistance + 4) continue
        const cos = (to.x * aim.x + to.y * aim.y) / d
        if (cos < cone) continue
        // The teammate whose range best matches the press (and the input direction).
        const score = Math.abs(d - length) / 4 + (1 - cos) * 3
        if (score < best) {
          best = score
          receiver = t
        }
      }
    }
    let target = addScaled(s.ball.pos, aim, length)
    if (receiver) {
      target = addScaled(receiver.pos, receiver.vel, 0.4)
      length = dist(s.ball.pos, target)
    }
    const apex = Math.min(
      CHIP.minApex + (CHIP.maxApex - CHIP.minApex) * pw,
      Math.max(CHIP.minApex, CHIP.apexBase + CHIP.apexPerMetre * length),
    )
    const vel = lobVelocity(s.ball.pos, target, apex, 0.85)
    const err = this.rng.gaussian() * attr(p.profile.attributes.passing, CHIP.passError[0], CHIP.passError[1])
    const h = fromAngle(Math.atan2(vel.y, vel.x) + err, Math.hypot(vel.x, vel.y))
    this.kick(p, h, vel.vz, 0, 'pass')
    s.ball.intendedReceiverId = receiver ? receiver.id : null
    s.ball.landing = addScaled(s.ball.pos, normalize(h), length * 0.85)
    s.ball.isShot = false
    this.emit({
      type: 'PassStarted',
      tick: s.tick,
      playerId: p.id,
      receiverId: receiver?.id ?? null,
      through: true,
    })
    // (A lofted ball to our keeper gives him shortly before it comes, as a pass along the floor.)
    if (receiver && p.team === s.humanTeam && receiver.role === 'GK')
      this.keeperHandover = { id: receiver.id, since: s.time }
    else if (receiver && human) this.setControlled(receiver.id)
  }

  /**
   * Assisted switching while defending: when the opponent passes, hand control to the defender who
   * can reach the pass target clearly sooner than the current player (with cooldown, never the keeper).
   */
  private assistDefensiveSwitch(target: Vec2): void {
    const s = this.state
    if (s.controlledId === null || s.autoSwitchCooldown > 0) return
    const current = this.player(s.controlledId)
    const currentT = estimateTimeToReach(current, target)
    let best: PlayerState | null = null
    let bestT = currentT - 0.45
    for (const p of s.players) {
      if (p.team !== s.humanTeam || p.role === 'GK' || p.offCourt || p.id === current.id) continue
      const t = estimateTimeToReach(p, target)
      if (t < bestT) {
        bestT = t
        best = p
      }
    }
    if (best) {
      this.setControlled(best.id)
      s.autoSwitchCooldown = SWITCHING.autoCooldown
    }
  }

  shoot(p: PlayerState, dir: Vec2, power: number): void {
    const s = this.state
    if (s.ball.ownerId !== p.id) return
    // A penalty, DFKSAF or direct free kick: first the run-up (`lockSetPieceTaker`), then the shot.
    const r = s.restart
    if (
      s.phase === 'restart' &&
      r?.ready &&
      r.takerId === p.id &&
      (r.kick || (r.type === 'freeKick' && r.direct))
    ) {
      if (r.runUp && !r.runUp.fire) return
      if (!r.runUp && (r.kick || r.readyTimer < RUN_UP.latest)) {
        r.runUp = { dir: { ...dir }, power, t: 0 }
        return
      }
    }
    const human = p.team === s.humanTeam && p.id === s.controlledId
    const kind = human && s.phase === 'play' ? this.shotKind : null
    if (human) this.shotKind = null
    const plan = planShot(s, p, dir, power, this.rng, kind ?? undefined)
    // Long range / tight angle and screening are judged at the moment of the shot.
    const keeper = s.players.find((q) => q.team !== p.team && q.role === 'GK')
    // (Not a penalty or DFKSAF: from the 10 m mark with nobody in the way it is a real chance.)
    s.ball.shotLongRange = !s.restart?.kick && isLongRangeShot(p.pos, s.teams[p.team].attackDir)
    s.ball.shotScreen = keeper ? screenFactor(s, p, keeper) : 0
    if (keeper) {
      keeper.shotStartX = keeper.pos.x
      keeper.shotStartOut = Math.abs(keeper.pos.y + s.teams[keeper.team].attackDir * COURT.halfLength)
    }
    this.kick(p, plan.velocity, plan.vz, plan.spin, 'shot')
    s.ball.isShot = true
    s.ball.shotPlaced = plan.placed
    s.ball.intendedReceiverId = null
    s.lastShot = { playerId: p.id, team: p.team, time: s.time }
    this.emit({ type: 'ShotTaken', tick: s.tick, playerId: p.id, team: p.team, speed: plan.speed })
  }

  /**
   * Goalkeeper throw from the hands with player-chosen direction and power. Low power bowls the ball
   * along the floor; high power is an overarm throw through the air. The teammate nearest the line of
   * the throw is marked as the receiver (runs to meet it; control switches to them).
   */
  throwBall(p: PlayerState, dir: Vec2, power: number): void {
    const s = this.state
    if (s.ball.ownerId !== p.id || !s.ball.inHands) return
    const a = p.profile.attributes
    const pw = clamp(power, 0, 1)
    const aim = len(dir) > 0.2 ? normalize(dir) : fromAngle(p.facing)
    const err = this.rng.gaussian() * attr(a.throwing, THROW.error[0], THROW.error[1]) * (0.6 + pw * 0.6)
    const angle = Math.atan2(aim.y, aim.x) + err
    const speed =
      THROW.minSpeed + (attr(a.throwing, THROW.maxSpeed[0], THROW.maxSpeed[1]) - THROW.minSpeed) * pw
    // Short press: bowled along the floor. Longer press: overarm, with a clearly higher arc than a
    // shot (it is thrown, not kicked).
    const overarm = pw > THROW.overarmPower
    const arc = overarm ? Math.pow((pw - THROW.overarmPower) / (1 - THROW.overarmPower), THROW.arcCurve) : 0
    const vz = overarm ? THROW.minVz + (THROW.maxVz - THROW.minVz) * arc : 0
    const vel = fromAngle(angle, overarm ? Math.max(speed, THROW.overarmMinSpeed) : speed)
    const receiver = this.receiverOnLine(p, vel)
    this.kick(p, vel, vz, 0, 'pass')
    s.ball.intendedReceiverId = receiver ? receiver.id : null
    s.ball.isShot = false
    this.emit({
      type: 'KeeperThrow',
      tick: s.tick,
      playerId: p.id,
      power: pw,
      receiverId: receiver?.id ?? null,
    })
    this.emit({
      type: 'PassStarted',
      tick: s.tick,
      playerId: p.id,
      receiverId: receiver?.id ?? null,
      through: false,
    })
    if (p.team === s.humanTeam) {
      // Control moves to the intended receiver, or to the outfield player nearest the throw line.
      const next =
        receiver ??
        s.players
          .filter((q) => q.team === p.team && q.role !== 'GK')
          .reduce((best, q) =>
            dist(q.pos, addScaled(p.pos, vel, 0.6)) < dist(best.pos, addScaled(p.pos, vel, 0.6)) ? q : best,
          )
      this.setControlled(next.id)
    }
  }

  /** Teammate closest to the line of a throw (ahead of the thrower, within 3 m of the line). */
  private receiverOnLine(p: PlayerState, vel: Vec2): PlayerState | null {
    const dirN = normalize(vel)
    let best: PlayerState | null = null
    let bestD = 3
    for (const t of this.state.players) {
      if (t.team !== p.team || t.id === p.id || t.offCourt) continue
      const to = sub(t.pos, p.pos)
      const along = to.x * dirN.x + to.y * dirN.y
      if (along < 1.5 || along > 32) continue
      const perp = Math.abs(to.x * dirN.y - to.y * dirN.x)
      if (perp < bestD) {
        bestD = perp
        best = t
      }
    }
    return best
  }

  tackle(p: PlayerState): void {
    if (p.tackleCooldown > 0 || this.state.phase !== 'play' || p.action === 'fall') return
    p.action = 'tackle'
    p.actionTime = 0
    p.tackleCooldown = PLAYER.tackleCooldown
    // (Counted per carrier: the next tackle on another man starts a new run.)
    const owner = this.state.ball.ownerId
    p.tackleStreak = p.tackleStreakTimer > 0 && owner === p.tackleStreakOn ? p.tackleStreak + 1 : 1
    p.tackleStreakOn = owner
    p.tackleStreakTimer = FOUL.repeatWindow
  }

  /**
   * The computer's poke: a defender at the ball stabs it away from the carrier (it runs loose), less
   * often when the carrier shields it with his body or the sole. Now and then a foul, mostly from behind.
   */
  poke(p: PlayerState): void {
    const s = this.state
    const b = s.ball
    if (s.phase !== 'play' || p.tackleCooldown > 0 || p.touchCooldown > 0 || p.action === 'fall') return
    if (b.ownerId === null || b.mode !== 'controlled' || b.inHands) return
    const owner = this.player(b.ownerId)
    if (owner.team === p.team || dist(p.pos, b.pos) > pokeReach(s, owner)) return
    p.tackleCooldown = PLAYER.tackleCooldown
    const ta = p.profile.attributes
    const oa = owner.profile.attributes
    const ratio = (ta.tackling + 20) / (oa.ballControl * 0.6 + oa.strength * 0.2 + oa.balance * 0.2 + 20)
    const toBall = sub(b.pos, owner.pos)
    const toOpp = sub(p.pos, owner.pos)
    const shielded = len(toBall) <= CONTROL.touchReach + 0.2 && toBall.x * toOpp.x + toBall.y * toOpp.y < 0
    const chance = clamp(
      POKE.base *
        ratio *
        (shielded ? attr(oa.strength, POKE.shield[0], POKE.shield[1]) : 1) *
        (owner.sole ? POKE.sole : 1) *
        (len(owner.vel) > POKE.dribble[0] ? POKE.dribble[1] : 1),
      0.08,
      0.75,
    )
    const success = this.rng.chance(chance)
    this.emit({ type: 'Tackle', tick: s.tick, playerId: p.id, success })
    const foul =
      (success ? POKE.wonFoul : POKE.failedFoul) *
      (1 + (FOUL.fromBehind - 1) * this.behindness(p, owner)) *
      attr(ta.tackling, FOUL.skill[0], FOUL.skill[1])
    // Surfing, the human is chopped down: on the sole a foul more often than not, sprinting across a
    // little less often (at speed the card rules give cautions of their own); now and then a caution.
    const surf = humanSurfing(s, owner)
    const surfFoul = surf === 'sole' ? HUMAN_PRESS.surfFoul : HUMAN_PRESS.sprintFoul
    const caution = surf === 'sole' ? HUMAN_PRESS.surfCaution : surf ? HUMAN_PRESS.sprintCaution : 0
    if (this.tryFoul(p, owner, surf ? Math.max(foul, surfFoul) : foul, caution)) return
    if (!success) {
      p.touchCooldown = 0.3
      return
    }
    // Stabbed loose, away from the carrier.
    owner.touchCooldown = 0.45
    const away = normalize(sub(b.pos, p.pos))
    b.ownerId = null
    b.mode = 'free'
    b.vel = fromAngle(Math.atan2(away.y, away.x) + this.rng.range(-0.6, 0.6), this.rng.range(2.5, 4.5))
    b.lastTouchId = p.id
    b.lastTouchTeam = p.team
    b.intendedReceiverId = null
    p.touchCooldown = 0.15
    this.emit({ type: 'BallIntercepted', tick: s.tick, playerId: p.id, team: p.team })
  }

  private kick(p: PlayerState, vel: Vec2, vz: number, spin: number, action: 'pass' | 'shot'): void {
    const b = this.state.ball
    const cl = this.state.clearance
    if (cl && p.team === cl.team && p.role === 'GK') cl.released = true
    const fromHands = b.inHands
    if (b.inHands) {
      // Released from the hands: bowled along the floor, or thrown overarm from shoulder height.
      b.inHands = false
      b.z = vz > 0 ? THROW.releaseHeight : 0
      b.vz = Math.max(0, vz)
    }
    b.ownerId = null
    b.mode = 'free'
    b.vel = { x: vel.x, y: vel.y }
    b.vz = vz
    b.spin = spin
    this.updateKeeperRetouch(p)
    if (p.role === 'GK' && this.inOwnHalf(p)) b.keeperRetouchId = p.id
    b.lastTouchId = p.id
    b.lastTouchTeam = p.team
    b.kickPos = { ...b.pos }
    b.kickTime = this.state.time
    b.shotPlaced = false
    b.lastKickerId = p.id
    // (Any of the human's own shots in open play can be bent for a moment after, X1.8.)
    const st = this.state
    this.aftertouch =
      EXPERIMENT.aftertouch &&
      action === 'shot' &&
      p.team === st.humanTeam &&
      p.id === st.controlledId &&
      !st.restart?.kick
        ? { playerId: p.id, until: st.time + AFTERTOUCH.window }
        : null
    b.landing = null
    b.duel = null
    b.contest = null
    p.touchCooldown = PLAYER.kickCooldown
    p.action = fromHands ? 'throw' : action
    b.thrownBy = fromHands ? p.id : null
    p.actionTime = 0
    p.buffered = null
    p.facing = Math.atan2(vel.y, vel.x)
    this.emit({ type: 'BallKicked', tick: this.state.tick, playerId: p.id, speed: len(vel) })
    const s = this.state
    if (s.phase === 'restart' && s.restart?.ready) {
      // Play restarts only with the kick. The taker may not touch the ball again until someone else has.
      s.indirectKickBy = s.restart.type === 'freeKick' && !s.restart.direct ? p.id : null
      s.phase = 'play'
      s.restart = null
      b.blockedTouchId = p.id
      this.emit({ type: 'PlayResumed', tick: s.tick })
    }
  }

  /**
   * Kick-ins, corners and kick-offs cannot be dribbled: once the taker is at the ball they stay put
   * (they may turn to aim) until they pass or shoot.
   */
  private lockSetPieceTaker(): void {
    const r = this.state.restart
    if (this.state.phase !== 'restart' || !r) return
    const taker = this.player(r.takerId)
    if (!r.ready) {
      // The human's taker on his way to the ball: the direction keys only aim the kick; he goes to his
      // place behind the ball by himself (the user, 2026-12-09: steering the aim walked him onto the
      // court, and the restart waited until he was back).
      // (No keys held: he is brought to the ball as before.)
      const keys = this.humanDir
      if (taker.id !== this.state.controlledId || r.type === 'goalClearance' || keys === null) return
      r.aimDir = clampRestartAim(this.state, r, keys)
      // A tired team's taker holds back for the substitutions (`RestartInfo.wait`).
      if (r.wait !== undefined && r.timer < r.wait) {
        taker.moveIntent = { x: 0, y: 0 }
        taker.sprint = false
        taker.sole = false
        return
      }
      const target = restartTakerSpot(this.state, r)
      const to = sub(routeAroundGoals(taker.pos, target), taker.pos)
      const d = len(to)
      taker.moveIntent =
        d > 0.04 ? addScaled({ x: 0, y: 0 }, normalize(to), clamp(d / 1.5, 0.3, 1)) : { x: 0, y: 0 }
      taker.faceTarget = d < 1 ? addScaled(r.spot, r.aimDir, 3) : null
      taker.sprint = false
      taker.sole = false
      return
    }
    if (r.runUp) {
      // The run-up: a couple of steps back from the ball, then into it and the shot.
      const ru = r.runUp
      ru.t += DT
      const spot = restartTakerSpot(this.state, r)
      const aim = normalize(r.aimDir)
      const back = ru.t < RUN_UP.backTime
      const target = back ? addScaled(spot, aim, -RUN_UP.back) : spot
      if (!back && (dist(taker.pos, spot) < RUN_UP.reach || ru.t > RUN_UP.maxTime)) {
        ru.fire = true
        this.shoot(taker, ru.dir, ru.power)
        return
      }
      const to = sub(target, taker.pos)
      taker.moveIntent =
        len(to) > 0.04
          ? addScaled({ x: 0, y: 0 }, normalize(to), back ? RUN_UP.backSpeed : RUN_UP.inSpeed)
          : { x: 0, y: 0 }
      taker.faceTarget = addScaled(r.spot, aim, 3)
      taker.sprint = false
      taker.sole = false
      return
    }
    // The human aims with the direction keys (the AI sets r.aimDir itself). The aim is kept legal:
    // kick-ins and corners must go into the court.
    if (taker.id === this.state.controlledId && len(taker.moveIntent) > 0.15) {
      r.aimDir = clampRestartAim(this.state, r, taker.moveIntent)
    }
    // The taker walks around the ball to stand behind it along the aim; the ball stays on the line.
    const target = restartTakerSpot(this.state, r)
    const to = sub(routeAroundGoals(taker.pos, target), taker.pos)
    const d = len(to)
    // A calm step round the ball (walking pace), not a dribble.
    taker.moveIntent =
      d > 0.04 ? addScaled({ x: 0, y: 0 }, normalize(to), Math.min(0.42, d / 0.35)) : { x: 0, y: 0 }
    taker.faceTarget = addScaled(r.spot, r.aimDir, 3)
    taker.sprint = false
    taker.sole = false
  }

  private updateActions(): void {
    const s = this.state
    for (const p of s.players) {
      p.touchCooldown = Math.max(0, p.touchCooldown - DT)
      p.tackleCooldown = Math.max(0, p.tackleCooldown - DT)
      p.tackleStreakTimer = Math.max(0, p.tackleStreakTimer - DT)
      if (p.tackleStreakTimer === 0) p.tackleStreak = 0
      if (p.action !== 'none') {
        p.actionTime += DT
        const duration =
          p.action === 'tackle'
            ? PLAYER.tackleDuration
            : p.action === 'save'
              ? p.saveDive
                ? 0.9
                : 0.6
              : p.action === 'fall'
                ? FALL.fallDuration
                : p.action === 'stumble'
                  ? FALL.stumbleDuration
                  : 0.35
        if (p.actionTime > duration) p.action = 'none'
      }
      // Fouled: on the floor he neither moves nor plays the ball; stumbling, he is slowed.
      if (p.action === 'fall') {
        p.moveIntent = { x: 0, y: 0 }
        p.sprint = false
        p.touchCooldown = Math.max(p.touchCooldown, DT * 2)
      } else if (p.action === 'stumble') {
        p.moveIntent = { x: p.moveIntent.x * FALL.stumbleSlow, y: p.moveIntent.y * FALL.stumbleSlow }
        p.sprint = false
      }
      if (p.action === 'tackle') {
        // Lunge towards the ball.
        const to = normalize(sub(s.ball.pos, p.pos))
        p.moveIntent = to
        p.sprint = true
      }
      if (p.buffered) {
        p.buffered.ttl -= DT
        if (p.buffered.ttl <= 0) p.buffered = null
      }
    }
  }

  // ---------------------------------------------------------------- ball control

  private updateBallControl(): void {
    const s = this.state
    const b = s.ball
    if (b.ownerId === null || b.mode !== 'controlled') return
    if (s.phase === 'restart' && s.restart?.ready) {
      // Ball rests on the spot until it is kicked; opponents must keep their distance (no challenges).
      b.pos = { ...s.restart.spot }
      b.vel = { x: 0, y: 0 }
      b.z = 0
      b.vz = 0
      return
    }
    const owner = this.player(b.ownerId)

    // Four-second rule: the keeper may control the ball (hands or feet) in the own half for 4 s.
    if (owner.role === 'GK' && this.inOwnHalf(owner) && s.phase === 'play') {
      b.handsTimer += DT
      if (b.handsTimer >= HANDS.holdLimit) {
        // Four seconds exceeded: indirect free kick to the opponents where the ball is (on the
        // penalty-area line if the offence was inside the area).
        this.emit({ type: 'KeeperHoldTimeout', tick: s.tick, playerId: owner.id })
        const other: TeamId = owner.team === 0 ? 1 : 0
        this.beginRestart('freeKick', other, this.freeKickSpot(owner.team, b.pos))
        return
      }
    }
    if (b.inHands) {
      // Held in the hands: no challenges possible; the ball moves with the keeper.
      const front = addScaled(owner.pos, fromAngle(owner.facing), HANDS.forward)
      b.pos = front
      b.vel = { x: owner.vel.x, y: owner.vel.y }
      b.z = HANDS.height
      b.vz = 0
      return
    }

    // Opponent challenges: tackles and close-contact steals.
    for (const o of s.players) {
      if (o.team === owner.team || o.touchCooldown > 0 || o.offCourt) continue
      // Lab drill: computer defenders do not take the ball off the carrier (a human defender does).
      if (s.drill && o.id !== s.controlledId) continue
      const d = dist(o.pos, b.pos)
      const tackling = o.action === 'tackle'
      // Turning on a man who is on his back, the carrier exposes the ball to him (longer reach, a
      // higher steal rate, no shielding) until he has come round.
      // (A sole feint keeps the ball away from him: the turn is slower, but not exposed.)
      const exposed = !tackling && !s.drill && !owner.sole && turningAgainst(owner, o)
      // A ball out of the carrier's own reach and nearer this man he can stretch a leg to and poke away
      // (`TOUCH.pokeReach`, X1.7). The human's man only: for the computer it took 9 of the benchmark's
      // chances down to 5 and changed its own play.
      const oa0 = owner.profile.attributes
      const outOfReach =
        !s.drill &&
        o.id === s.controlledId &&
        o.team === s.humanTeam &&
        dist(b.pos, owner.pos) >
          (owner.sole ? TOUCH.soleReach : attr(oa0.ballControl, TOUCH.reach[0], TOUCH.reach[1])) &&
        d < dist(b.pos, owner.pos)
      const reach = Math.max(
        tackling ? 0.8 : exposed ? CONTROL.exposedTurn.reach : CONTROL.pickupRadius,
        outOfReach ? TOUCH.pokeReach : 0,
      )
      if (d > reach) continue
      const poke = d > CONTROL.pickupRadius && !tackling && !exposed
      const ta = o.profile.attributes
      const oa = owner.profile.attributes
      const ratio = (ta.tackling + 20) / (oa.ballControl * 0.6 + oa.strength * 0.2 + oa.balance * 0.2 + 20)
      let success: boolean
      if (tackling) {
        success = this.rng.chance(
          clamp(CONTROL.tackleStealChance * ratio * (owner.sole ? 0.75 : 1), 0.15, 0.92),
        )
        o.action = 'none'
        o.touchCooldown = success ? 0 : 0.35
        this.emit({ type: 'Tackle', tick: s.tick, playerId: o.id, success })
        if (this.tryFoul(o, owner, this.tackleFoulChance(o, owner, success))) return
      } else {
        let rate = CONTROL.stealRate * ratio * (owner.sole ? 0.4 : 1)
        if (o.id === s.controlledId && o.sprint && len(o.vel) > CONTROL.chargeSpeed)
          rate *= CONTROL.humanChargeStealFactor
        const toBall = sub(b.pos, owner.pos)
        const toOpp = sub(o.pos, owner.pos)
        const ballDist = len(toBall)
        // The human running into a carrier shielding the ball with the sprint held: always a foul
        // (the user, 2026-12-13).
        if (
          o.id === s.controlledId &&
          o.team === s.humanTeam &&
          !s.drill &&
          o.sprint &&
          len(o.vel) > CONTROL.chargeSpeed &&
          ballDist <= CONTROL.touchReach + 0.2 &&
          toBall.x * toOpp.x + toBall.y * toOpp.y < 0 &&
          this.tryFoul(o, owner, 1)
        )
          return
        if (exposed) rate *= CONTROL.exposedTurn.rateFactor
        else if (ballDist > CONTROL.touchReach + 0.2)
          rate *= CONTROL.looseBallStealFactor // knocked ahead
        else if (toBall.x * toOpp.x + toBall.y * toOpp.y < 0)
          // Shielded: the dribbler's body is between the opponent and the ball.
          rate *= attr(oa.strength, CONTROL.shieldFactor[0], CONTROL.shieldFactor[1])
        // An exposed ball (out of the carrier's reach, nearer this man): he simply plays it (X1.2).
        const ownerReach = owner.sole ? TOUCH.soleReach : attr(oa.ballControl, TOUCH.reach[0], TOUCH.reach[1])
        const loose = !s.drill && ballDist > ownerReach && d < ballDist
        success = loose || this.rng.chance(rateToChance(rate, DT))
        // A ball won in close contact is now and then a foul instead, mostly from behind.
        if (success && !loose) {
          const risk =
            FOUL.contactSteal *
            // (Not "from behind" when he turned the ball into the man on his back.)
            (exposed
              ? FOUL.exposedTurn
              : FOUL.contactSide + (1 - FOUL.contactSide) * this.behindness(o, owner)) *
            attr(ta.tackling, FOUL.skill[0], FOUL.skill[1])
          if (this.tryFoul(o, owner, risk)) return
        }
      }
      if (success) {
        owner.touchCooldown = 0.45
        // (A keeper taking a ball the carrier let run away wins it cleanly.)
        const runaway = o.role === 'GK' && !tackling && dist(owner.pos, b.pos) > TOUCH.reach[1]
        // (Stretched for beyond his pickup reach: always poked loose, never taken cleanly.)
        if (!runaway && (poke || this.rng.chance(0.4))) {
          // Poked loose rather than cleanly won.
          const away = normalize(sub(b.pos, owner.pos))
          b.ownerId = null
          b.mode = 'free'
          // (A stretched poke goes on from the defender's side of the ball, away from the carrier too.)
          const from = poke ? normalize(sub(b.pos, o.pos)) : away
          const dirP = poke ? normalize(add(from, away)) : away
          b.vel = add(
            fromAngle(Math.atan2(dirP.y, dirP.x) + this.rng.range(-0.8, 0.8), this.rng.range(2.5, 5)),
            { x: o.vel.x * 0.3, y: o.vel.y * 0.3 },
          )
          b.lastTouchId = o.id
          b.lastTouchTeam = o.team
          b.intendedReceiverId = null
          o.touchCooldown = 0.15
        } else {
          this.giveBall(o)
        }
        this.emit({ type: 'BallIntercepted', tick: s.tick, playerId: o.id, team: o.team })
        return
      }
    }

    const a = owner.profile.attributes
    owner.dribbleTouchTimer = Math.max(0, owner.dribbleTouchTimer - DT)
    b.z = 0
    b.vz = 0
    if (s.phase !== 'play') {
      // A restart being taken: the ball is placed at the taker's feet (restart placement, not a dribble).
      b.vel = { x: owner.vel.x, y: owner.vel.y }
      b.pos = addScaled(owner.pos, fromAngle(owner.facing), CONTROL.dribbleOffset)
      return
    }
    // Independent ball (X1.2): between touches it only rolls (`stepBall`); a touch is one impulse when it
    // is within his reach. Nothing pulls it to his feet or turns it with him.
    const rel = sub(b.pos, owner.pos)
    const d = len(rel)
    if (d > TOUCH.loseDistance) {
      b.ownerId = null
      b.mode = 'free'
      return
    }
    // A pass or shot pressed while the touch is still running ahead: played when it is back at his feet.
    if (owner.buffered && d <= CONTROL.kickReach) {
      this.runBuffered(owner)
      return
    }
    // (A human sprint with the meter in the red gives no pace, so no sprint touch either.)
    const human = owner.id === s.controlledId && owner.team === s.humanTeam
    // His own touch (X1.5): the right stick pushes it that way, L3 / R3 stops it dead.
    if (human && this.flick && d <= TOUCH.turnReach) {
      const f = this.flick.dir
      this.flick = null
      this.flickHold = TOUCH.flickHold
      owner.dribbleTouchTimer = TOUCH.interval.normal
      if (len(f) < 0.1) {
        b.vel = { x: 0, y: 0 }
        return
      }
      // (Pushed off his own pace: about `flickLength` m away from him that way, as it rolls out.)
      const err =
        this.rng.gaussian() * attr(a.ballControl, TOUCH.spread[0], TOUCH.spread[1]) * TOUCH.turnError
      const push = fromAngle(angleOf(f) + err)
      const sp = Math.sqrt(2 * TOUCH.flickSlowing * TOUCH.flickLength)
      b.vel = { x: owner.vel.x + push.x * sp, y: owner.vel.y + push.y * sp }
      return
    }
    if (human && this.flickHold > 0) return
    const speed = len(owner.vel)
    const sprinting = owner.sprint
    const mode = owner.sole ? 'close' : sprinting ? 'sprint' : 'normal'
    const reach = owner.sole ? TOUCH.soleReach : attr(a.ballControl, TOUCH.reach[0], TOUCH.reach[1])
    // Where he wants the ball: where he is asked to go (the stick, or the computer's move).
    const stick = owner.moveIntent
    const still = len(stick) < TOUCH.still
    // Turning without the sprint (the user, 2026-12-16: a 90° turn at a run must keep the ball at his
    // feet): a ball within `turnReach` m going another way than he now wants is turned with one touch
    // onto his new line, a short way ahead of where he will be. With the sprint held a sharp turn
    // still leaves it rolling the old way.
    // (A real turn of its run is played at once; a ball merely lying off his line waits for the interval.)
    // (Human and computer alike, the user 2026-12-16: for the human only, the computer's turns lost
    // the ball and seven AI tests failed.)
    const cut = human && mode === 'sprint' && !still && this.sprintCutHeld(owner)
    if ((mode !== 'sprint' || (owner.sprintAmount ?? 1) < 0.5 || cut) && !still && d <= TOUCH.turnReach) {
      const want = angleOf(stick)
      const off = len(b.vel) > 0.5 ? Math.abs(angleDiff(angleOf(b.vel), want)) : 0
      const offPos = Math.abs(angleDiff(angleOf(rel), want))
      const ready = owner.dribbleTouchTimer <= 0
      if (off > TOUCH.turnFrom || (ready && offPos > TOUCH.turnFrom && d > reach * 0.6)) {
        const T = TOUCH.turnGather
        const spot = addScaled(addScaled(owner.pos, owner.vel, T), fromAngle(want), TOUCH.turnAhead)
        // (The looser aim is for a real turn; a ball merely off his line on a straight run is set back
        // with the normal aim, else it wandered 0.37 m to his side at a jog.)
        const turning = off > TOUCH.turnFrom
        const err =
          this.rng.gaussian() *
          attr(a.ballControl, TOUCH.spread[0], TOUCH.spread[1]) *
          (turning ? TOUCH.turnError : 1) *
          tiredFactor(owner, TIRED_PLAY.error)
        const v = { x: (spot.x - b.pos.x) / T, y: (spot.y - b.pos.y) / T }
        const aim = angleOf(v) + err
        const sp = len(v)
        b.vel = { x: Math.cos(aim) * sp, y: Math.sin(aim) * sp }
        owner.dribbleTouchTimer = TOUCH.interval.close
        return
      }
    }
    // The human at a sprint, the ball leaving his line in a slight turn (`TOUCH.sprintTurnMax`): he
    // touches it back onto it now, before it is out of his reach for good.
    const steerBack = human && mode === 'sprint' && !still && this.sprintBallLeaving(owner, rel)
    // (On the sole he stretches to stop it: as far as a turn touch reaches.)
    if (d > (still && mode === 'close' ? TOUCH.turnReach : steerBack ? TOUCH.sprintReach : reach)) return
    // At a sprint he cannot play it back through his own body: asked to go more than
    // `TOUCH.sprintBackFrom` rad off his run while still running, the ball rolls on (the user: with the
    // sprint a sharp turn is a different matter; it is the non-sprint turn touch that keeps it).
    // (The human's man: the computer's carriers turn as before.)
    if (
      human &&
      mode === 'sprint' &&
      (owner.sprintAmount ?? 1) >= 0.5 &&
      !still &&
      speed > TOUCH.sprintBackSpeed &&
      Math.abs(angleDiff(angleOf(owner.vel), angleOf(stick))) > TOUCH.sprintBackFrom
    )
      return
    // (Between touches he waits, unless he is about to run past it: then he plays it on at once.)
    const runningOver = !still && rel.x * owner.vel.x + rel.y * owner.vel.y < TOUCH.overrun * speed
    const early = steerBack && owner.dribbleTouchTimer < TOUCH.interval.sprint - TOUCH.sprintTurnGap
    if (owner.dribbleTouchTimer > 0 && !runningOver && !early) return
    if (still && mode === 'close') {
      // On the sole with no direction (X1.3): an opponent within `TOUCH.shieldFrom` m and he rolls it
      // under his sole to the far side of his body from him (a slow roll, `shieldRoll` m/s at most);
      // nobody near: he stops it dead where it is.
      const opp = this.nearestOpponent(owner, TOUCH.shieldFrom)
      if (opp) {
        const away = normalize(sub(owner.pos, opp.pos))
        const spot = addScaled(owner.pos, away, TOUCH.shieldBehind)
        const to = sub(spot, b.pos)
        const sp = Math.min(TOUCH.shieldRoll, len(to) / TOUCH.turnGather)
        const n = normalize(to)
        b.vel = { x: owner.vel.x + n.x * sp, y: owner.vel.y + n.y * sp }
      } else b.vel = { x: owner.vel.x, y: owner.vel.y }
      owner.dribbleTouchTimer = TOUCH.interval.close
      return
    }
    if (still) {
      // No direction: he stops most of its pace (on the sole it is stopped dead, above).
      const keep = mode === 'close' ? 0 : TOUCH.trapKeep
      b.vel = {
        x: owner.vel.x + (b.vel.x - owner.vel.x) * keep,
        y: owner.vel.y + (b.vel.y - owner.vel.y) * keep,
      }
      owner.dribbleTouchTimer = TOUCH.interval.close
      return
    }
    const want = angleOf(stick)
    const dir = fromAngle(want)
    const ahead = rel.x * dir.x + rel.y * dir.y
    const ballAlong = b.vel.x * dir.x + b.vel.y * dir.y
    const ballOff = len(b.vel) > 0.5 ? Math.abs(angleDiff(angleOf(b.vel), want)) : Math.PI
    // (Played at the pace he can hold, not one he is losing: a tiring sprint left it running away.)
    const pace = clamp(owner.vel.x * dir.x + owner.vel.y * dir.y, 0, maxSpeedFor(owner, true, human))
    // Already rolling his way ahead of him: let it run (unless it is drifting off his line: where it
    // will be `TOUCH.driftLook` s on more than `driftMax` m to his side, else it wandered 0.37 m off).
    const drift = Math.abs(
      rel.x * -dir.y + rel.y * dir.x + (b.vel.x * -dir.y + b.vel.y * dir.x) * TOUCH.driftLook,
    )
    if (
      ballOff < TOUCH.onLine &&
      ahead > TOUCH.ahead &&
      ballAlong >= pace * 0.9 &&
      (!human || drift < TOUCH.driftMax)
    )
      return
    // (A half-pressed trigger plays a touch between the normal one and the close or sprint one, X1.4.)
    const blend =
      mode === 'close' ? (owner.soleAmount ?? 1) : mode === 'sprint' ? (owner.sprintAmount ?? 1) : 0
    const extra =
      attr(a.dribbling, TOUCH.extra.normal[0], TOUCH.extra.normal[1]) * (1 - blend) +
      attr(a.dribbling, TOUCH.extra[mode][0], TOUCH.extra[mode][1]) * blend
    // How sharply the touch turns the ball, at what pace: the sharper and faster, the less true.
    const turn = Math.min(Math.PI, ballOff) * clamp(speed / PLAYER.sprintSpeed[1], 0, 1)
    let spread =
      attr(a.ballControl, TOUCH.spread[0], TOUCH.spread[1]) +
      TOUCH.turnSpread * turn * attr(a.agility, 1.15, 0.85) +
      (ahead < -0.1 ? TOUCH.behindSpread : 0)
    // A ball beside or behind him is played through in front of him (a drag through, not a slow roll
    // past his body that left it behind him for the whole touch).
    let push = pace + extra + Math.max(0, -ahead) / TOUCH.catchUp
    // (At a stretch he only turns it back onto his line, at his own pace: he closes the gap.)
    if (steerBack && d > reach) push = pace
    spread *= tiredFactor(owner, TIRED_PLAY.error)
    const heavy = this.heavyDribbleTouch(owner)
    if (heavy) {
      push += this.rng.range(LIVELY_BALL.heavyExtra[0], LIVELY_BALL.heavyExtra[1])
      spread += LIVELY_BALL.heavyAngle
    }
    // A ball off his line is played back towards it a little (else the aim errors add up into a ball
    // drifting off to his side), at most `TOUCH.lineMax` rad.
    const lat = rel.x * -dir.y + rel.y * dir.x
    const back = ahead > 0 ? clamp(-lat * TOUCH.lineBack, -TOUCH.lineMax, TOUCH.lineMax) : 0
    const aim = fromAngle(want + back + this.rng.gaussian() * spread)
    b.vel = { x: aim.x * push, y: aim.y * push }
    owner.dribbleTouchTimer = TOUCH.interval.normal * (1 - blend) + TOUCH.interval[mode] * blend
    if (heavy) {
      // Away from his feet: a loose ball he has to chase (the opponents' `poorTouch` trigger).
      b.ownerId = null
      b.mode = 'free'
      b.lastTouchId = owner.id
      b.lastTouchTeam = owner.team
      b.lastKickerId = null
      b.intendedReceiverId = null
      owner.touchCooldown = LIVELY_BALL.heavyGap
      this.emit({ type: 'BallKicked', tick: s.tick, playerId: owner.id, speed: push })
    }
  }

  /** The human turns sharply at a sprint: does the ball come with him (`TOUCH.sprintCut`, once a turn)? */
  private sprintCutHeld(owner: PlayerState): boolean {
    const want = angleOf(owner.moveIntent)
    const run = this.state.ball.vel
    const turn = len(run) > 0.5 ? Math.abs(angleDiff(angleOf(run), want)) : 0
    const same = this.sprintCut !== null && Math.abs(angleDiff(this.sprintCut.dir, want)) < 0.6
    if (turn <= TOUCH.sprintTurnMax) {
      if (!same || turn < TOUCH.turnFrom) this.sprintCut = null
      return this.sprintCut?.ok ?? false
    }
    if (!same) {
      const c = attr(owner.profile.attributes.ballControl, TOUCH.sprintCut[0], TOUCH.sprintCut[1])
      const pressed = this.state.players.some(
        (o) => o.team !== owner.team && !o.offCourt && dist(o.pos, owner.pos) < TOUCH.sprintCutMan,
      )
      const hard = pressed || this.state.time - this.sprintCutAt < TOUCH.sprintCutAgain
      this.sprintCutAt = this.state.time
      const fast = len(owner.vel) > TOUCH.sprintBackSpeed
      const chance = (hard ? c * TOUCH.sprintCutHard : c) * tiredFactor(owner, TIRED_PLAY.cut)
      this.sprintCut = { dir: want, ok: fast && this.rng.chance(chance) }
    }
    return this.sprintCut!.ok
  }

  /** The ball drifts off the line the sprinting human asks for, by no more than a slight turn. */
  private sprintBallLeaving(owner: PlayerState, rel: Vec2): boolean {
    const b = this.state.ball
    const want = angleOf(owner.moveIntent)
    if (len(b.vel) < 0.5 || Math.abs(angleDiff(angleOf(b.vel), want)) > TOUCH.sprintTurnMax) return false
    const dir = fromAngle(want)
    if (rel.x * dir.x + rel.y * dir.y < 0) return false
    const lat = rel.x * -dir.y + rel.y * dir.x
    const latVel = (b.vel.x - owner.vel.x) * -dir.y + (b.vel.y - owner.vel.y) * dir.x
    return lat * latVel >= 0 && Math.abs(lat + latVel * TOUCH.driftLook) > TOUCH.driftMax
  }

  /**
   * A dribble touch with an opponent within `LIVELY_BALL.heavyPressure` m is now and then a heavy one:
   * more often the closer he is, for a poorer and a more tired ball player; half as often for the human.
   */
  private heavyDribbleTouch(owner: PlayerState): boolean {
    const near = this.nearestOpponentDistance(owner)
    const L = LIVELY_BALL
    if (near >= L.heavyPressure) return false
    const close = clamp(1 - (near - 0.6) / (L.heavyPressure - 0.6), 0, 1)
    const tired = 1 - fatigue(owner.stamina, owner.shift)
    const chance =
      attr(owner.profile.attributes.ballControl, L.heavyChance[0], L.heavyChance[1]) *
      close *
      (1 + L.heavyTired * tired) *
      (owner.id === this.state.controlledId ? L.heavyHuman : 1)
    return this.rng.chance(chance)
  }

  /**
   * A teammate's pass faster than `LIVELY_BALL.receiveFrom` m/s (relative) with an opponent within
   * `receivePressure` m of the receiver: a heavy first touch, more often for a firmer ball, a closer
   * opponent and a poorer first touch; half as often for the human.
   */
  private heavyReceive(p: PlayerState, rel: number): boolean {
    const L = LIVELY_BALL
    if (rel <= L.receiveFrom) return false
    const near = this.nearestOpponentDistance(p)
    if (near >= L.receivePressure) return false
    const close = clamp(1 - (near - 0.6) / (L.receivePressure - 0.6), 0, 1)
    const firm = clamp((rel - L.receiveFrom) / (CONTROL.cleanControlSpeed - L.receiveFrom), 0, 1)
    const chance =
      attr(p.profile.attributes.firstTouch, L.receiveChance[0], L.receiveChance[1]) *
      close *
      firm *
      (p.id === this.state.controlledId ? L.heavyHuman : 1)
    return this.rng.chance(chance)
  }

  private nearestOpponentDistance(p: PlayerState): number {
    let near = Infinity
    for (const o of this.state.players)
      if (o.team !== p.team && !o.offCourt && !o.sentOff) near = Math.min(near, dist(o.pos, p.pos))
    return near
  }

  /** Facing that turns the back to the nearest opponent within 3 m (shielding), else no change. */
  /** The nearest opponent within `range` m, or null. */
  private nearestOpponent(p: PlayerState, range: number): PlayerState | null {
    let near: PlayerState | null = null
    let nd = range
    for (const o of this.state.players) {
      if (o.team === p.team || o.offCourt) continue
      const d = dist(o.pos, p.pos)
      if (d < nd) {
        nd = d
        near = o
      }
    }
    return near
  }

  private shieldFacing(p: PlayerState): Vec2 | null {
    let near: PlayerState | null = null
    let nd = 3
    for (const o of this.state.players) {
      if (o.team === p.team) continue
      const d = dist(o.pos, p.pos)
      if (d < nd) {
        nd = d
        near = o
      }
    }
    return near ? addScaled(p.pos, normalize(sub(p.pos, near.pos)), 3) : null
  }

  private giveBall(p: PlayerState): void {
    const s = this.state
    const b = s.ball
    const prevTeam = s.possessionTeam
    const passer = b.lastTouchId
    const wasPass = b.intendedReceiverId !== null && b.lastTouchTeam === p.team && passer !== p.id
    // A keeper may use the hands only in their own penalty area and not from a teammate's pass.
    // Hands are allowed in the own area unless a teammate deliberately kicked the ball to him (back
    // pass, kick-in...). Saves, his own parries, rebounds and deflections may all be picked up.
    const teammateKick =
      b.lastKickerId !== null && b.lastKickerId !== p.id && this.player(b.lastKickerId).team === p.team
    b.inHands =
      p.role === 'GK' && !teammateKick && b.lastTouchTeam !== null && this.inOwnPenaltyArea(p, b.pos)
    b.lastKickerId = null
    b.handsTimer = 0
    if (b.inHands) {
      // Gathered into the hands at once (no frame with the ball on the floor), turned to the court: a
      // save or a catch never leaves him facing his own goal.
      p.facing = s.teams[p.team].attackDir > 0 ? Math.PI / 2 : -Math.PI / 2
      p.faceTarget = null
      b.pos = addScaled(p.pos, fromAngle(p.facing), HANDS.forward)
      b.vel = { x: p.vel.x, y: p.vel.y }
      b.z = HANDS.height
      b.vz = 0
    } else if (
      p.role !== 'GK' &&
      b.z < PLAYER.ballContactHeight &&
      p.id === s.controlledId &&
      p.team === s.humanTeam &&
      this.humanDir !== null &&
      s.phase === 'play'
    ) {
      this.directedFirstTouch(p, this.humanDir)
    } else if (b.z < PLAYER.ballContactHeight) {
      // The first touch takes the pace off the ball: it stays at his feet instead of rolling on. (The
      // keeper's feet too: a team-mate's ball he may not handle kept its pace and, with the X1 free
      // ball, rolled on "his" past him into the net; the user, 2026-12-16, seen in the running game.)
      const rv = sub(b.vel, p.vel)
      const rs = len(rv)
      if (rs > CONTROL.receiveCushion) b.vel = addScaled(p.vel, rv, CONTROL.receiveCushion / rs)
    }
    this.updateKeeperRetouch(p)
    if (wasPass && passer !== null) s.lastPass = { from: passer, to: p.id }
    else if (s.lastPass?.to !== p.id) s.lastPass = null
    b.ownerId = p.id
    b.duel = null
    b.contest = null
    b.mode = 'controlled'
    if (b.blockedTouchId !== p.id) b.blockedTouchId = null
    b.lastTouchId = p.id
    b.lastTouchTeam = p.team
    b.intendedReceiverId = null
    b.isShot = false
    b.spin = 0
    p.aiHoldTimer = 0
    p.aiChallengeTimer = 0
    p.action = 'receive'
    p.actionTime = 0
    if (wasPass && passer !== null)
      this.emit({ type: 'PassCompleted', tick: s.tick, playerId: passer, receiverId: p.id })
    if (prevTeam !== p.team) {
      s.possessionTeam = p.team
      s.possessionSinceTick = s.tick
      this.emit({ type: 'PossessionChanged', tick: s.tick, team: p.team })
    }
    // Human team: control follows the ball carrier (outfield players only).
    // Human team: control follows the ball carrier, including the keeper (throws / feet play).
    if (p.team === s.humanTeam) this.setControlled(p.id)
    else if (s.humanTeam !== null && p.team !== s.humanTeam && s.control.defensiveSwitch === 'assisted')
      this.autoSwitchDefender()

    // Execute a buffered one-touch action.
    this.runBuffered(p)
  }

  /** A buffered pass or shot (one-touch play, or pressed while his touch was running ahead). */
  private runBuffered(p: PlayerState): void {
    const buf = p.buffered
    if (!buf) return
    p.buffered = null
    const dir = this.keeperSafeAim(p, buf.dir)
    const gk = buf.kind === 'pass' ? this.passToOwnKeeper(p, dir, buf.power) : null
    if (gk) this.pass(p, dir, false, gk, buf.power)
    else if (buf.kind === 'pass' && buf.chip) this.chip(p, dir, buf.power ?? 0)
    else if (buf.kind === 'pass') this.pass(p, dir, buf.through, null, buf.power)
    else this.shoot(p, dir, buf.power)
    if (buf.kind === 'pass' && buf.run) this.passAndRun(p)
  }

  /** Distance from the player's own goal line (metres). */
  private ownGoalDepth(p: PlayerState): number {
    return COURT.halfLength + this.state.teams[p.team].attackDir * p.pos.y
  }

  /**
   * The human's pass aimed at our own keeper (the team-mate nearest its line, within 0.5 rad), or null.
   * It goes along the floor to his feet whatever button (the user, 2026-12-16: a chipped or through
   * ball back to him flew over him or past him, led towards the goal, into the net or out).
   */
  private passToOwnKeeper(p: PlayerState, dir: Vec2, power?: number): PlayerState | null {
    const s = this.state
    if (p.id !== s.controlledId || p.team !== s.humanTeam || p.role === 'GK') return null
    // (The man the assisted pass would pick; on manual, the team-mate nearest the aim within 0.3 rad.)
    const assist = s.control.passAssist
    let to: PlayerState | null = null
    if (assist !== 'manual')
      to = chooseReceiver(s, p, dir, assist === 'semi' ? PASS.semiAssistConeCos : PASS.assistConeCos, power)
    else {
      let bestOff = 0.3
      for (const q of s.players) {
        if (q.team !== p.team || q.id === p.id || q.offCourt || q.sentOff) continue
        const off = Math.abs(angleDiff(angleOf(dir), angleOf(sub(q.pos, p.pos))))
        if (off < bestOff) {
          bestOff = off
          to = q
        }
      }
    }
    return to && to.role === 'GK' ? to : null
  }

  /** The human keeper on the ball near his goal: an aim back at his own goal is mirrored to the court. */
  private keeperSafeAim(p: PlayerState, dir: Vec2): Vec2 {
    const s = this.state
    if (p.role !== 'GK' || p.id !== s.controlledId || s.ball.ownerId !== p.id) return dir
    const a = s.teams[p.team].attackDir
    if (dir.y * a >= 0 || this.ownGoalDepth(p) > KEEPER_SAFETY.aimDepth) return dir
    return { x: dir.x, y: -dir.y }
  }

  /** The human keeper on the ball close to his goal does not step back with it (sideways is kept). */
  private keeperSafeMove(p: PlayerState, dir: Vec2): Vec2 {
    const s = this.state
    if (p.role !== 'GK' || s.ball.ownerId !== p.id) return { x: dir.x, y: dir.y }
    const a = s.teams[p.team].attackDir
    if (dir.y * a >= 0 || this.ownGoalDepth(p) > KEEPER_SAFETY.moveDepth) return { x: dir.x, y: dir.y }
    return { x: dir.x, y: 0 }
  }

  // ---------------------------------------------------------------- ball physics + contacts

  private updateBall(): void {
    const s = this.state
    const b = s.ball
    if (b.mode === 'dead') return
    // A ball held in the hands is carried, not simulated.
    if (b.inHands) return
    stepBall(b, DT, {
      onSubstep: (ball) => (s.phase === 'play' && ball.mode === 'free' ? this.ballContacts(ball) : false),
      onPostHit: (speed) => this.emit({ type: 'PostHit', tick: s.tick, speed }),
      onWallHit: (speed) => this.emit({ type: 'WallHit', tick: s.tick, speed }),
      onBounce: (speed) => this.emit({ type: 'BallBounced', tick: s.tick, speed }),
    })
    if (s.phase !== 'play') return
    // Indirect free kick: once anybody else has touched the ball, a goal counts again.
    if (s.indirectKickBy !== null && b.lastTouchId !== s.indirectKickBy) s.indirectKickBy = null

    const goal = isGoal(b)
    if (goal !== 0 && s.indirectKickBy !== null) {
      // Straight into the goal from an indirect free kick: no goal, goal clearance to the defenders.
      const defending: TeamId = s.teams[0].attackDir === goal ? 1 : 0
      s.indirectKickBy = null
      this.beginRestart('goalClearance', defending, { x: 0, y: goal * (COURT.halfLength - 1.2) }, true)
      return
    }
    if (goal !== 0 && b.thrownBy !== null && b.lastTouchId === b.thrownBy) {
      // Straight in from a keeper's throw: no goal at either end. Into his own goal a corner to the
      // opponents, into theirs a goal clearance to them.
      const defending: TeamId = s.teams[0].attackDir === goal ? 1 : 0
      const own = this.player(b.thrownBy).team === defending
      b.thrownBy = null
      if (own)
        this.beginRestart(
          'corner',
          defending === 0 ? 1 : 0,
          { x: Math.sign(b.pos.x || 1) * (COURT.halfWidth - 0.15), y: goal * (COURT.halfLength - 0.15) },
          true,
        )
      else this.beginRestart('goalClearance', defending, { x: 0, y: goal * (COURT.halfLength - 1.2) }, true)
      return
    }
    if (goal !== 0) {
      // Goal at +y is scored by the team attacking +y.
      const team: TeamId = s.teams[0].attackDir === goal ? 0 : 1
      s.score[team]++
      b.ownerId = null
      b.mode = 'free'
      s.phase = 'goal'
      s.phaseTimer = 0
      const last = b.lastTouchId
      const ours = last !== null && this.player(last).team === team
      const shot =
        s.lastShot && s.lastShot.team === team && s.time - s.lastShot.time < 2.5 ? s.lastShot : null
      // In off the keeper or a defender: the shooter's goal.
      const scorer = ours ? last : (shot?.playerId ?? null)
      const assist =
        scorer === null
          ? null
          : shot && shot.playerId !== scorer
            ? shot.playerId // a teammate turned his shot in
            : s.lastPass?.to === scorer
              ? s.lastPass.from
              : null
      const scorerSlot = scorer ?? last
      s.goals.push({
        team,
        scorerId: scorerSlot,
        assistId: assist,
        scorerProfileId: scorerSlot !== null ? this.player(scorerSlot).profile.id : null,
        assistProfileId: assist !== null ? this.player(assist).profile.id : null,
        ownGoal: scorer === null && last !== null,
        at: (s.half - 1) * s.rules.halfLength + (s.rules.halfLength - s.clock),
      })
      s.lastPass = null
      s.lastShot = null
      if (s.control.goalCelebration) {
        // By the touch line in the opponents' half, on the scorer's side (clear of their kick-off places).
        const from = ours ? this.player(last).pos : b.pos
        s.celebration = {
          team,
          spot: { x: from.x >= 0 ? 7.6 : -7.6, y: s.teams[team].attackDir * 10 },
          since: null,
        }
      }
      this.goalAgainstShortTeam((1 - team) as TeamId)
      this.emit({ type: 'GoalScored', tick: s.tick, team, scorerId: scorer, score: [s.score[0], s.score[1]] })
      return
    }

    const out = checkOutOfPlay(b)
    if (out) {
      const lastTeam = b.lastTouchTeam ?? 0
      const other: TeamId = lastTeam === 0 ? 1 : 0
      if (out.line === 'side') {
        const spot = {
          x: Math.sign(out.x) * COURT.halfWidth,
          y: clamp(out.y, -COURT.halfLength + 0.3, COURT.halfLength - 0.3),
        }
        this.beginRestart('kickIn', other, spot, true)
      } else {
        // Which team defends this goal line?
        const defending: TeamId = s.teams[0].attackDir === Math.sign(out.y) ? 1 : 0
        if (lastTeam === defending) {
          const attacking: TeamId = defending === 0 ? 1 : 0
          this.beginRestart(
            'corner',
            attacking,
            {
              x: Math.sign(out.x || 1) * (COURT.halfWidth - 0.15),
              y: Math.sign(out.y) * (COURT.halfLength - 0.15),
            },
            true,
          )
        } else {
          const gy = Math.sign(out.y) * (COURT.halfLength - 1.2)
          this.beginRestart('goalClearance', defending, { x: clamp(out.x, -2.5, 2.5), y: gy }, true)
        }
      }
    }
  }

  /** Player interactions with a free ball during a physics substep. Returns true if the ball changed. */
  private ballContacts(b: BallState): boolean {
    const s = this.state
    for (const p of s.players) {
      if (p.id === b.blockedTouchId || p.offCourt) continue
      // Beaten to a marked pass: he does not get a foot to it.
      if (b.duel?.receiverWins && p.id === b.duel.defenderId) continue
      // Beaten in the contest for a loose ball.
      if (b.contest && p.id === b.contest.loserId && s.time < b.contest.until) continue
      const dx = b.pos.x - p.pos.x
      const dy = b.pos.y - p.pos.y
      const d = Math.hypot(dx, dy)
      // Goal clearance: the released ball touched by anybody before it has left the penalty area —
      // retaken (the keeper's throw must clear the area; nobody may block it inside).
      const cl = s.clearance
      if (
        cl &&
        cl.released &&
        p.touchCooldown <= 0 &&
        d < playerRadius(p) + BALL.radius + 0.25 &&
        b.z < PLAYER.ballContactHeight &&
        this.inClearanceArea(b.pos)
      ) {
        this.emit({ type: 'ClearanceRetaken', tick: s.tick, team: cl.team, playerId: p.id })
        this.beginRestart('goalClearance', cl.team, cl.spot)
        return true
      }
      if (p.touchCooldown > 0) {
        // Even after a failed save attempt the keeper's body still stops the ball (no passing through).
        if (p.role === 'GK' && p.action === 'save' && d < playerRadius(p) + BALL.radius && b.z < 1.9) {
          const n = d > 1e-6 ? { x: dx / d, y: dy / d } : { x: 0, y: -s.teams[p.team].attackDir }
          if (b.vel.x * n.x + b.vel.y * n.y < 0) {
            // A block, not a clean save: the ball is still pushed away from goal, more weakly.
            this.parryAway(p, b, len(b.vel), 0.6)
            this.emit({ type: 'Save', tick: s.tick, playerId: p.id, caught: false })
            return true
          }
        }
        continue
      }

      if (p.role === 'GK' && b.lastTouchTeam !== p.team && this.goalkeeperSave(p, b, d)) return true
      // Second-possession rule: a keeper who released the ball in the own half may not play it again
      // there before an opponent has touched it (only an involuntary rebound off the body).
      const retouchBanned = p.id === b.keeperRetouchId && this.inOwnHalf(p)
      // An opponent's shot reaches the keeper only through the save logic above (catch, parry or
      // block): never via an ordinary first touch, which would bypass the catch rules.
      const keeperFacingShot = p.role === 'GK' && b.isShot && b.lastTouchTeam !== p.team

      const bodyR = playerRadius(p) + BALL.radius
      // Coming to meet a pass does not make it harder to control (the foot cushions it): the part of
      // his movement towards the ball is left out of the relative speed for passes and loose balls.
      let pv = p.vel
      const bs = len(b.vel)
      if (!b.isShot && bs > 0.5) {
        const along = (p.vel.x * b.vel.x + p.vel.y * b.vel.y) / bs
        if (along < 0) pv = { x: p.vel.x - (b.vel.x / bs) * along, y: p.vel.y - (b.vel.y / bs) * along }
      }
      const rel = Math.hypot(b.vel.x - pv.x, b.vel.y - pv.y)
      // A computer defender is no wider than his legs for a pass going past him (see defenderLegs).
      const theirPass =
        p.role !== 'GK' &&
        p.id !== s.controlledId &&
        !b.isShot &&
        b.lastTouchTeam !== null &&
        b.lastTouchTeam !== p.team &&
        b.intendedReceiverId !== null &&
        bs > 3
      const foot = p.aiState === 'intercept' || p.action === 'tackle' || b.duel?.defenderId === p.id
      const legs = foot ? CONTROL.defenderFootOut : CONTROL.defenderLegs
      const pickupR = p.role === 'GK' ? 0.62 : theirPass ? legs : CONTROL.pickupRadius
      const touchR = theirPass && b.z < PLAYER.ballContactHeight ? legs : bodyR
      // Lab drill: a computer defender lets the attackers' pass or shot go by (a human defender
      // does not), and a teammate does not get in the way of the practised shot.
      if (
        s.drill &&
        p.role !== 'GK' &&
        p.id !== s.controlledId &&
        bs > 2 &&
        b.lastTouchTeam !== null &&
        (b.lastTouchTeam !== p.team || (b.isShot && b.lastTouchId !== p.id && bs > 8))
      )
        continue
      // An opponent's shot hitting an outfield defender is a block: it rebounds off him (leg or
      // body), it is not brought under control. Only a weak, slow shot can be stopped.
      if (
        p.role !== 'GK' &&
        b.isShot &&
        b.lastTouchTeam !== p.team &&
        rel > CONTROL.blockControlSpeed &&
        d < pickupR &&
        b.z < PLAYER.ballContactHeight
      ) {
        const n = d > 1e-6 ? { x: dx / d, y: dy / d } : normalize({ x: -b.vel.x, y: -b.vel.y })
        this.deflect(p, b, n.x, n.y)
        return true
      }
      // Playing it anyway (the human's keeper, or the keeper meeting a team-mate's ball played to him)
      // is an offence: indirect free kick to the opponents (Law 12). An involuntary rebound off the
      // body is not (the ball goes on past him, below).
      if (
        retouchBanned &&
        !s.drill &&
        s.phase === 'play' &&
        b.lastTouchTeam === p.team &&
        b.lastTouchId !== p.id &&
        (p.id === s.controlledId || b.intendedReceiverId === p.id) &&
        d < pickupR &&
        b.z < PLAYER.ballContactHeight
      ) {
        this.emit({ type: 'KeeperBackPass', tick: s.tick, playerId: p.id })
        this.beginRestart('freeKick', p.team === 0 ? 1 : 0, this.freeKickSpot(p.team, b.pos))
        return true
      }
      if (!retouchBanned && !keeperFacingShot && d < pickupR && b.z < PLAYER.ballContactHeight) {
        const a = p.profile.attributes
        // A teammate's pass is expected and taken cleanly even when firm; an opponent stepping into a
        // firm pass often gets only a touch on it and it bounces off him.
        const opponentsBall = b.lastTouchTeam !== null && b.lastTouchTeam !== p.team && !b.isShot
        let clean: number = opponentsBall ? CONTROL.opponentCleanSpeed : CONTROL.cleanControlSpeed
        const lively = !s.drill && s.phase === 'play' && p.role !== 'GK'
        // Reaching for their pass at the edge of his reach: only a touch on a firm ball (`LIVELY_BALL`).
        // (Not the marker who has won a marked-pass duel: that is decided already.)
        if (
          lively &&
          opponentsBall &&
          b.intendedReceiverId !== null &&
          b.duel?.defenderId !== p.id &&
          d > pickupR * LIVELY_BALL.edgeReach
        )
          clean = Math.min(clean, LIVELY_BALL.edgeCleanSpeed)
        if (rel <= clean) {
          // A teammate's firm pass with an opponent at him: now and then it bounces off the foot.
          if (lively && !opponentsBall && !b.isShot && this.heavyReceive(p, rel)) {
            this.heavyTouch(p, b, rel)
            return true
          }
          this.giveBall(p)
          return true
        }
        if (rel < CONTROL.maxControlSpeed) {
          const t = (rel - clean) / (CONTROL.maxControlSpeed - clean)
          const chance = clamp(1 - t * attr(a.firstTouch, 1.1, 0.55) * (opponentsBall ? 1.6 : 1), 0.05, 1)
          if (this.rng.chance(chance)) {
            // A controlled but heavy first touch: the ball bounces off the foot a few metres away.
            if (p.role !== 'GK' && this.rng.chance(t * attr(a.firstTouch, 0.55, 0.12))) {
              this.heavyTouch(p, b, rel)
              return true
            }
            this.giveBall(p)
            return true
          }
          if (opponentsBall && p.role !== 'GK') {
            // Not controlled: it strikes his foot or shin and bounces away.
            this.deflect(p, b, dx / (d || 1), dy / (d || 1))
            return true
          }
        }
      }
      if (!retouchBanned && this.stretchFor(p, b, dx, dy, d, rel)) return true
      if (!retouchBanned && this.reachesLoose(p, b, d, rel)) {
        this.giveBall(p)
        return true
      }
      // The human's man in the way of the opponents' lifted ball at body height: chest it down, or a
      // header / a touch off his body (`AIR_TOUCH`).
      if (
        p.id === s.controlledId &&
        p.role !== 'GK' &&
        !s.drill &&
        !b.isShot &&
        b.lastTouchTeam !== null &&
        b.lastTouchTeam !== p.team &&
        b.z >= PLAYER.ballContactHeight &&
        b.z < AIR_TOUCH.maxHeight &&
        d < AIR_TOUCH.reach
      ) {
        const ft = p.profile.attributes.firstTouch
        if (
          b.z < AIR_TOUCH.chestHeight &&
          rel < CONTROL.maxControlSpeed &&
          this.rng.chance(attr(ft, AIR_TOUCH.chestControl[0], AIR_TOUCH.chestControl[1]))
        )
          this.giveBall(p)
        else this.deflect(p, b, dx / (d || 1), dy / (d || 1))
        return true
      }
      if (d < touchR && b.z < 1.8) {
        this.deflect(p, b, dx / (d || 1), dy / (d || 1))
        return true
      }
    }
    return false
  }

  /**
   * A pass not quite to him: as it goes past, the receiver stretches for it — brings it under control
   * or gets a toe to it. Not with an opponent nearer to the ball than he is.
   */
  private stretchFor(p: PlayerState, b: BallState, dx: number, dy: number, d: number, rel: number): boolean {
    if (p.role === 'GK' || b.intendedReceiverId !== p.id || b.isShot || b.lastTouchId === p.id) return false
    const a = p.profile.attributes
    if (d > attr(a.agility, LOOSE_BALL.stretch[0], LOOSE_BALL.stretch[1])) return false
    if (b.z > PLAYER.ballContactHeight || rel > CONTROL.maxControlSpeed) return false
    // (While it is still coming nearer he takes it in the normal way.)
    if (dx * b.vel.x + dy * b.vel.y <= 0) return false
    if (this.state.players.some((o) => o.team !== p.team && dist(o.pos, b.pos) < d)) return false
    if (this.rng.chance(attr(a.firstTouch, LOOSE_BALL.stretchControl[0], LOOSE_BALL.stretchControl[1])))
      this.giveBall(p)
    else this.heavyTouch(p, b, rel)
    return true
  }

  /** A slow loose ball just out of his stride: he puts a foot to it (`LOOSE_BALL.reach`). */
  private reachesLoose(p: PlayerState, b: BallState, d: number, rel: number): boolean {
    const s = this.state
    if (p.role === 'GK' || s.drill || s.phase !== 'play' || b.isShot || b.duel || b.contest) return false
    if (b.intendedReceiverId !== null && b.intendedReceiverId !== p.id) return false
    if (d > LOOSE_BALL.reach || rel > LOOSE_BALL.reachSpeed || b.z > 0.3) return false
    return !s.players.some((o) => o.id !== p.id && !o.offCourt && dist(o.pos, b.pos) < d)
  }

  /**
   * A pass nobody is meant for, or that its receiver cannot get to, belongs to the teammate who gets
   * there first (the human player's control goes with it). Two opponents reaching a loose ball together
   * contest it: the winner is drawn from who is nearer to it in time and from their qualities.
   */
  private updateLooseBall(): void {
    const s = this.state
    const b = s.ball
    if (s.phase !== 'play' || b.mode !== 'free' || b.isShot || b.lastTouchTeam === null || s.clearance) return
    if (b.z > 1 && b.landing === null) return
    const team = b.lastTouchTeam
    const age = s.time - b.kickTime
    if (b.landing === null && s.tick % 6 === 0 && (b.intendedReceiverId === null || age > 0.2)) {
      const now = b.intendedReceiverId !== null ? this.player(b.intendedReceiverId) : null
      const skip = age < 0.6 ? b.lastTouchId : null
      const best = now && (now.team !== team || now.role === 'GK') ? null : quickestToBall(s, team, skip)
      if (best && best.id !== now?.id) {
        const gain = (now ? meetBall(s, now).time : Infinity) - meetBall(s, best).time
        if (gain > 0.35) {
          // (After a deflection or a heavy touch it is a loose ball, not a pass.)
          if (b.lastKickerId !== null && b.duel === null) b.intendedReceiverId = best.id
          const c = s.controlledId
          if (team === s.humanTeam && c !== null && c !== best.id && s.autoSwitchHold <= 0)
            if (meetBall(s, this.player(c)).time - meetBall(s, best).time > 0.35) this.setControlled(best.id)
        }
      }
    }
    if (s.drill || b.duel || b.contest || b.z > PLAYER.ballContactHeight) return
    if (b.intendedReceiverId !== null && !(age > 0.4 && len(b.vel) < 4)) return
    const near = ([0, 1] as const).map((t) => {
      let best: PlayerState | null = null
      for (const p of s.players)
        if (
          p.team === t &&
          p.role !== 'GK' &&
          !p.offCourt &&
          p.touchCooldown <= 0 &&
          dist(p.pos, b.pos) < LOOSE_BALL.contestDistance
        )
          if (!best || dist(p.pos, b.pos) < dist(best.pos, b.pos)) best = p
      return best
    })
    const [home, away] = near
    if (!home || !away) return
    const lead = meetBall(s, away).time - meetBall(s, home).time
    // (Clearly first: he simply gets it.)
    if (!(Math.abs(lead) < LOOSE_BALL.even)) return
    const quality = (p: PlayerState) => {
      const a = p.profile.attributes
      return (a.strength + a.tackling + a.balance + a.acceleration + a.anticipation) / 5
    }
    const chance = clamp(0.5 + (quality(home) - quality(away)) / 120 + lead * 1.2, 0.15, 0.85)
    const loser = this.rng.chance(chance) ? away : home
    // The man who loses the race for it now and then fouls the winner, mostly from behind.
    const winner = loser === home ? away : home
    const risk =
      FOUL.looseBall *
      (FOUL.contactSide + (1 - FOUL.contactSide) * this.behindness(loser, winner)) *
      attr(loser.profile.attributes.tackling, FOUL.skill[0], FOUL.skill[1])
    if (this.tryFoul(loser, winner, risk)) return
    // (Kept off it only until the winner can be there: else it runs on past them both.)
    // A winner who cannot get to it soon has not won it: no contest, the nearer man plays it.
    const there = meetBall(s, winner).time
    if (there > LOOSE_BALL.lostFor) return
    b.contest = { loserId: loser.id, until: s.time + Math.min(LOOSE_BALL.lostFor, there + 0.1) }
    // The winner within a stretch of it wins it now: he gets his body in and takes it (the user,
    // 2026-12-16: the loser nearer to it was kept off it while the winner was still a metre short, and
    // the ball ran on past both).
    if (dist(winner.pos, b.pos) <= LOOSE_BALL.contestTake && winner.touchCooldown <= 0) {
      b.contest = null
      this.giveBall(winner)
    }
  }

  /**
   * The human's first touch with the stick held (X1.6): the ball is taken off his own pace the way the
   * stick points, a short way (`TOUCH.first`), a long one with the sprint (by how far RT is pressed),
   * dead with the sole. Its aim error grows with a poorer first touch, a firmer ball and a ball
   * turned further from the way it came.
   */
  private directedFirstTouch(p: PlayerState, dir: Vec2): void {
    const b = this.state.ball
    const F = TOUCH.first
    const rv = sub(b.vel, p.vel)
    if (p.sole) {
      b.vel = { x: p.vel.x, y: p.vel.y }
      return
    }
    // (The button itself: meeting the pass, the assist may have set his own sprint.)
    const length = this.humanSprintHeld ? F.normal + (F.sprint - F.normal) * (p.sprintAmount ?? 1) : F.normal
    const turn = len(rv) > 0.5 ? Math.abs(angleDiff(angleOf(rv), angleOf(dir))) / Math.PI : 0
    const spread =
      attr(p.profile.attributes.firstTouch, F.spread[0], F.spread[1]) *
      (1 + len(rv) / F.paceFor) *
      (1 + turn * F.turnFactor)
    const push = fromAngle(angleOf(dir) + this.rng.gaussian() * spread)
    const sp = Math.sqrt(2 * TOUCH.flickSlowing * length)
    b.vel = { x: p.vel.x + push.x * sp, y: p.vel.y + push.y * sp }
    p.dribbleTouchTimer = TOUCH.interval.normal
  }

  /** Heavy first touch: the ball is touched but runs on, slowed, in roughly its own direction. */
  private heavyTouch(p: PlayerState, b: BallState, rel: number): void {
    const dir = normalize(b.vel)
    const spd = clamp(rel * this.rng.range(0.22, 0.36), 2, 5.5)
    const ang = Math.atan2(dir.y, dir.x) + this.rng.range(-0.6, 0.6)
    b.vel = add(fromAngle(ang, spd), { x: p.vel.x * 0.4, y: p.vel.y * 0.4 })
    b.z = 0
    b.vz = Math.max(0, b.vz * 0.2)
    const intercepted = b.lastTouchTeam !== p.team
    this.updateKeeperRetouch(p)
    b.mode = 'free'
    b.ownerId = null
    b.lastKickerId = null
    b.blockedTouchId = null
    b.lastTouchId = p.id
    b.lastTouchTeam = p.team
    b.duel = null
    b.intendedReceiverId = null
    b.isShot = false
    p.touchCooldown = 0.22
    this.emit({ type: 'BallKicked', tick: this.state.tick, playerId: p.id, speed: spd })
    if (intercepted)
      this.emit({ type: 'BallIntercepted', tick: this.state.tick, playerId: p.id, team: p.team })
  }

  private deflect(p: PlayerState, b: BallState, nx: number, ny: number): void {
    const vn = b.vel.x * nx + b.vel.y * ny
    let vx = b.vel.x
    let vy = b.vel.y
    if (vn < 0) {
      vx -= 1.3 * vn * nx
      vy -= 1.3 * vn * ny
    }
    const keep = 0.45
    b.vel = {
      x: vx * keep + p.vel.x * 0.4 + this.rng.range(-0.6, 0.6),
      y: vy * keep + p.vel.y * 0.4 + this.rng.range(-0.6, 0.6),
    }
    b.vz = Math.max(0, b.vz * 0.3 + this.rng.range(0, 1.2))
    b.pos = {
      x: p.pos.x + nx * (playerRadius(p) + BALL.radius + 0.01),
      y: p.pos.y + ny * (playerRadius(p) + BALL.radius + 0.01),
    }
    const intercepted = b.lastTouchTeam !== p.team
    this.updateKeeperRetouch(p)
    b.lastKickerId = null
    b.blockedTouchId = null
    b.lastTouchId = p.id
    b.lastTouchTeam = p.team
    b.duel = null
    b.intendedReceiverId = null
    b.isShot = false
    p.touchCooldown = 0.18
    // The ball off one of the human team's outfield players (a block, a deflection): he is the one
    // the human now controls, in every switching mode.
    if (p.team === this.state.humanTeam && p.role !== 'GK' && this.state.phase === 'play') {
      this.setControlled(p.id)
      this.state.autoSwitchHold = 0
    }
    if (intercepted)
      this.emit({ type: 'BallIntercepted', tick: this.state.tick, playerId: p.id, team: p.team })
  }

  /** Reach-based goalkeeper save. One attempt per shot; outcome depends on reflexes, speed and reach. */
  private goalkeeperSave(gk: PlayerState, b: BallState, d: number): boolean {
    const speed = len(b.vel)
    const diving = gk.aiState === 'save'
    // (Lab drill: the practice keeper covers less of the goal.)
    const practice = this.state.drill && gk.id !== this.state.controlledId
    const reach = (diving ? PLAYER.goalkeeperDiveReach : PLAYER.goalkeeperReach) * (practice ? 0.6 : 1)
    if (speed < 3 || d > reach || b.z > PLAYER.goalkeeperReachHeight) return false
    // A shot going clearly over the bar or wide of the posts is left alone.
    if (b.isShot && this.missesGoal(gk, b)) return false
    // Wait for the moment of closest approach: no early lunge while the ball is still coming closer.
    const rvx = b.vel.x - gk.vel.x
    const rvy = b.vel.y - gk.vel.y
    const toGkX = gk.pos.x - b.pos.x
    const toGkY = gk.pos.y - b.pos.y
    const rv = Math.hypot(rvx, rvy)
    const approaching = rvx * toGkX + rvy * toGkY > 0
    if (approaching && rv > 1e-6) {
      const closest = Math.abs(rvx * toGkY - rvy * toGkX) / rv
      // ...but at the latest when the ball reaches his body (a shot straight at him).
      if (closest < d - 0.08 && d > playerRadius(gk) + BALL.radius + 0.15) return false
    }
    const a = gk.profile.attributes
    const reachFrac = d / reach
    const heightPenalty = b.z > 1.6 ? 0.12 : 0
    // Reaction time: the longer the ball has travelled since the kick, the better the keeper has seen it.
    const flight = dist(b.kickPos, b.pos)
    const reactionBonus = clamp((flight - 10) / 14, 0, 1) * attr(a.gkPositioning, 0.3, 0.45)
    let p = clamp(
      attr(a.reflexes, 0.6, 0.95) +
        reactionBonus -
        Math.max(0, speed - 12) * 0.028 -
        reachFrac * reachFrac * (diving ? 0.4 : 0.45) -
        heightPenalty,
      0.05,
      0.985,
    )
    // Long-range or tight-angle shot: a keeper with a clear view saves almost everything he reaches;
    // screening ("maski") hides the ball and makes it dangerous.
    const longShot = b.isShot && b.shotLongRange
    if (longShot) {
      const screen = b.shotScreen
      const clear = SCREEN.clearSave + attr(a.reflexes, -0.03, 0.015)
      p = clamp(
        clear + (SCREEN.screenedSave - clear) * screen - reachFrac * reachFrac * 0.25 * screen,
        0.05,
        0.995,
      )
    }
    gk.touchCooldown = 0.35 // one attempt
    gk.action = 'save'
    gk.actionTime = 0
    // Mostly a standing save, steering the ball wide; a dive only for a ball towards a corner at full
    // stretch (low or mid height).
    // Judged by where the ball would cross the goal line relative to where he stands (his own
    // movement towards the ball must not turn a corner shot into a standing save).
    const lineY = -this.state.teams[gk.team].attackDir * COURT.halfLength
    const crossX = Math.abs(b.vel.y) > 0.5 ? b.pos.x + (b.vel.x * (lineY - b.pos.y)) / b.vel.y : b.pos.x
    // A dive only when he is caught off-centre (at the near post or further out wide) and the shot goes
    // accurately to the far post, out of reach from where he stands. From the middle he never dives:
    // he steers it wide standing up.
    // Judged from where he stood when the shot was struck (he may already have moved across).
    const startX = gk.shotStartX ?? gk.pos.x
    const offCentre = Math.abs(startX) > 0.6
    const farPost = Math.sign(crossX) !== Math.sign(startX) && Math.abs(crossX) > 0.9
    gk.saveDive = b.isShot && offCentre && farPost && Math.abs(crossX - startX) > 1.4 && b.z < 1.7
    gk.shotStartX = null
    // The side of the save in his own frame (+1 = his left), fixed now: once the ball is caught it sits
    // in front of him (or a parry sends it away) and must not flip the dive to the other side.
    // A dive goes towards where the shot crosses the line (the far post).
    const sideX = (gk.saveDive ? crossX : b.pos.x) - gk.pos.x
    const sideY = gk.saveDive ? 0 : b.pos.y - gk.pos.y
    // He squares up to the ball for the save (a keeper shuffling across, or a human keeper facing the
    // way he was moving, would otherwise reach out to his front or back instead of to the side).
    if (speed > 3) gk.facing = Math.atan2(-b.vel.y, -b.vel.x)
    const fwdX = Math.cos(gk.facing)
    const fwdY = Math.sin(gk.facing)
    // Mostly the ball's side of his body; at his body, the side it is heading to (the far post in a dive).
    const local = sideX * fwdY - sideY * fwdX
    const heading = b.vel.x * fwdY - b.vel.y * fwdX
    gk.saveSide = (Math.abs(local) > 0.12 ? local : heading || local) >= 0 ? 1 : -1
    // A placed low shot into the corner (a tap): reaching it is harder (the further he has to
    // stretch, the less likely) and it cannot be held.
    if (b.isShot && b.shotPlaced && !longShot) p = clamp(p - 0.3 * reachFrac, 0.05, 0.995)
    // Off his line and square to the shooter when it was struck (angle narrowed): a modest bonus.
    const startOut = gk.shotStartOut ?? 0
    gk.shotStartOut = null
    if (b.isShot && startOut > KEEPER_NARROW.from)
      p = Math.min(0.97, p + KEEPER_NARROW.bonus * Math.min(1, (startOut - KEEPER_NARROW.from) / 0.8))
    // A shot from the side, struck outside the penalty-area arc: the keeper covering his near post
    // saves almost everything — except a ball into the near top corner.
    const k = b.kickPos
    if (b.isShot && Math.abs(k.x) > 3 && !this.inOwnPenaltyArea(gk, k)) {
      const tLine = Math.abs(b.vel.y) > 0.5 ? (lineY - b.pos.y) / b.vel.y : 0
      const zAtLine = b.z + b.vz * tLine - 0.5 * BALL.gravity * tLine * tLine
      const nearTop = Math.sign(crossX) === Math.sign(k.x) && zAtLine > SIDE_SHOT.nearTopHeight
      if (!nearTop) p = Math.max(p, SIDE_SHOT.save + attr(a.reflexes, -0.03, 0.02))
    }
    // Lab drill: the computer keeper is a practice keeper (the finish of the move is what is trained);
    // applied last so no other rule lifts it back.
    if (practice) p *= 0.25
    if (!this.rng.chance(p)) {
      // Beaten: the hands go to the side where it goes in (a shot across him passes in front of one
      // shoulder and into the net by the other), not to where the ball was at the attempt.
      if (b.isShot) {
        const inLocal = (crossX - gk.pos.x) * fwdY - (lineY - gk.pos.y) * fwdX
        if (Math.abs(inLocal) > 0.12) gk.saveSide = inLocal >= 0 ? 1 : -1
      }
      return false
    }
    // Catch when the ball is manageable and the keeper may use the hands (own penalty area);
    // otherwise parry it wide, away from goal.
    const clearLongShot = longShot && b.shotScreen < 0.25
    // A placed shot can only be held when it comes at him (no stretch); a firmer one when it is
    // manageable.
    const placedAtHim = b.isShot && b.shotPlaced && reachFrac < 0.45 && b.z < 1.4
    const catchable =
      (!(b.isShot && b.shotPlaced) || placedAtHim) &&
      this.inOwnPenaltyArea(gk, b.pos) &&
      (clearLongShot
        ? // Seen all the way: caught unless it is at full stretch or very high.
          b.z < 1.9 && d < PLAYER.goalkeeperReach
        : speed < attr(a.handling, 15, 21) + (flight > 15 ? 3 : 0) &&
          b.z < 1.8 &&
          d < PLAYER.goalkeeperReach * 0.85)
    this.emit({ type: 'Save', tick: this.state.tick, playerId: gk.id, caught: catchable })
    if (catchable) {
      gk.touchCooldown = 0
      b.z = 0
      b.vz = 0
      b.vel = { x: 0, y: 0 }
      this.giveBall(gk)
      // Caught in a dive: the dive is still shown (the ball drawn between his gloves), not cut off by
      // the receive pose.
      if (gk.saveDive) {
        gk.action = 'save'
        gk.actionTime = 0
      }
    } else {
      this.parryAway(gk, b, speed, 1)
    }
    return true
  }

  /**
   * Parry / block: steer the ball wide, away from the goal and towards the nearer side, where it
   * usually goes out for a corner or to a wide area instead of back into the danger zone.
   */
  private parryAway(gk: PlayerState, b: BallState, speed: number, strength: number): void {
    const dir = this.state.teams[gk.team].attackDir
    const side =
      Math.abs(b.pos.x) > 0.3 ? Math.sign(b.pos.x) : Math.sign(b.vel.x) || (this.rng.chance(0.5) ? 1 : -1)
    const lateral = speed * this.rng.range(0.3, 0.45) * strength
    const forward = speed * this.rng.range(0.06, 0.2) * strength
    b.vel = { x: side * lateral, y: dir * forward }
    b.vz = this.rng.range(0.8, 2.5) * strength
    // Out of the keeper's body so the ball does not stick to him.
    const n = normalize(b.vel)
    const sep = playerRadius(gk) + BALL.radius + 0.02
    b.pos = { x: gk.pos.x + n.x * sep, y: gk.pos.y + n.y * sep }
    b.lastKickerId = null
    b.blockedTouchId = null
    b.lastTouchId = gk.id
    b.lastTouchTeam = gk.team
    b.isShot = false
    b.intendedReceiverId = null
    gk.touchCooldown = Math.max(gk.touchCooldown, 0.3)
  }

  /** Ballistic estimate: will this ball pass over the crossbar or wide of the keeper's goal? */
  private missesGoal(gk: PlayerState, b: BallState): boolean {
    const goalY = -this.state.teams[gk.team].attackDir * COURT.halfLength
    const vy = b.vel.y
    if (Math.abs(vy) < 0.5 || Math.sign(goalY - b.pos.y) !== Math.sign(vy)) return false
    const t = (goalY - b.pos.y) / vy
    const zAt = b.z + b.vz * t - 0.5 * BALL.gravity * t * t
    const xAt = b.pos.x + b.vel.x * t
    return zAt > COURT.goalHeight + 0.05 || Math.abs(xAt) > COURT.goalHalfWidth + 0.25
  }

  /** In the player's own half (the keeper rules refer to it). */
  private inOwnHalf(p: PlayerState): boolean {
    return this.state.teams[p.team].attackDir * p.pos.y <= 0
  }

  /** An opponent of the blocked keeper touching the ball lifts the second-possession ban. */
  private updateKeeperRetouch(p: PlayerState): void {
    const b = this.state.ball
    if (b.keeperRetouchId !== null && this.player(b.keeperRetouchId).team !== p.team) b.keeperRetouchId = null
  }

  // ---------------------------------------------------------------- phases and restarts

  /**
   * Start a restart. With `ballInFlight` (the ball has just gone out) the ball keeps its trajectory
   * off the court — to the boards and back — and is placed on the spot a moment later.
   */
  /**
   * Foul chance of a tackle that reached the carrier (`FOUL`): a failed one now and then, a won one
   * rarely; far more often from behind, at full speed, through a man shielding the ball (his body
   * between the tackler and the ball) and for the second or third tackle on him in a row. A tackle at
   * full sprint into a shielding carrier, or hacking at one again and again, is a foul nearly always.
   */
  private tackleFoulChance(o: PlayerState, owner: PlayerState, success: boolean): number {
    const b = this.state.ball
    const toBall = sub(b.pos, owner.pos)
    const toOpp = sub(o.pos, owner.pos)
    const shielded = len(toBall) <= CONTROL.touchReach + 0.2 && toBall.x * toOpp.x + toBall.y * toOpp.y < 0
    const speed = clamp((len(o.vel) - FOUL.speed[0]) / (FOUL.speed[1] - FOUL.speed[0]), 0, 1)
    const repeats = o.tackleStreak - 1 // (this tackle is already counted)
    let chance =
      (success ? FOUL.wonTackle : FOUL.failedTackle) *
      (1 + (FOUL.fromBehind - 1) * this.behindness(o, owner)) *
      (shielded ? FOUL.shielded : 1) *
      (1 + FOUL.atSpeed * speed) *
      (1 + FOUL.repeated * repeats) *
      attr(o.profile.attributes.tackling, FOUL.skill[0], FOUL.skill[1])
    if (shielded && speed >= 0.8) chance = Math.max(chance, FOUL.sprintIntoShield)
    // The human at a sprint into a shielding carrier: always (the user, 2026-12-13).
    if (
      shielded &&
      o.id === this.state.controlledId &&
      o.team === this.state.humanTeam &&
      o.sprint &&
      len(o.vel) > CONTROL.chargeSpeed
    )
      return 1
    if (shielded && repeats >= 1) chance = Math.max(chance, FOUL.hacking[Math.min(repeats, 2) - 1]!)
    return Math.min(chance, FOUL.max)
  }

  /** How much the opponent comes from behind the carrier: 0 from the front, 0.3 from the side, 1 from behind-side on. */
  private behindness(o: PlayerState, owner: PlayerState): number {
    const f = fromAngle(owner.facing)
    const u = normalize(sub(o.pos, owner.pos))
    return clamp(0.3 - (f.x * u.x + f.y * u.y), 0, 1)
  }

  /**
   * Physical play between opponents in body contact (`PHYSICAL`): shoulder charges and pushing near the
   * ball, a runner blocked away from it, a carrier held by the man on his back.
   */
  private updatePhysicalContacts(): void {
    const s = this.state
    if (s.phase !== 'play' || s.drill) {
      this.holdTimes.clear()
      return
    }
    const P = PHYSICAL
    const b = s.ball
    const owner = b.ownerId !== null && b.mode === 'controlled' ? s.players[b.ownerId]! : null
    const ps = s.players
    const out = (p: PlayerState) => p.offCourt || p.sentOff || p.role === 'GK' || p.action === 'fall'
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]!
      if (out(a)) continue
      for (let j = i + 1; j < ps.length; j++) {
        const c = ps[j]!
        if (c.team === a.team || out(c)) continue
        const key = i * 64 + j
        const d = dist(a.pos, c.pos)
        if (owner === a || owner === c) {
          if (this.holding(owner, owner === a ? c : a, key, d)) return
        }
        if (d > playerRadius(a) + playerRadius(c) + P.contactSlack) continue
        const last = this.contactSeen.get(key)
        const fresh = last === undefined || s.time - last > P.spellGap
        this.contactSeen.set(key, s.time)
        const near =
          owner === a || owner === c || Math.min(dist(a.pos, b.pos), dist(c.pos, b.pos)) < P.playingDistance
        if (
          near
            ? this.shoulderToShoulder(a, c, fresh)
            : this.blocking(a, c, fresh) || this.blocking(c, a, fresh)
        )
          return
      }
    }
  }

  /** Near the ball: barging in from behind is a pushing foul; side by side, a fair shoulder charge. */
  private shoulderToShoulder(a: PlayerState, c: PlayerState, fresh: boolean): boolean {
    const P = PHYSICAL
    for (const [back, front] of [
      [a, c],
      [c, a],
    ] as const) {
      if (this.behindness(back, front) < P.behind) continue
      const u = normalize(sub(front.pos, back.pos))
      const closing = (back.vel.x - front.vel.x) * u.x + (back.vel.y - front.vel.y) * u.y
      if (fresh && closing > P.pushClosing && !this.inOwnPenaltyArea(back, front.pos))
        return this.tryFoul(back, front, P.pushFoul, 0, true)
      return false
    }
    // (Shoulder to shoulder racing for a loose ball or a pass: against a carrier the steals and the
    // shielding are the contact.)
    if (this.state.ball.mode !== 'free') return false
    const va = len(a.vel)
    const vc = len(c.vel)
    if (va < P.chargeSpeed || vc < P.chargeSpeed) return false
    if ((a.vel.x * c.vel.x + a.vel.y * c.vel.y) / (va * vc) < P.chargeAlign) return false
    // The heavier and stronger man moves the other more (as in the collisions).
    const mass = (p: PlayerState) => p.profile.weightKg * (0.6 + p.profile.attributes.strength / 250)
    const ma = mass(a)
    const mc = mass(c)
    const n = normalize(sub(a.pos, c.pos))
    for (const [p, share, sign] of [
      [a, mc / (ma + mc), 1],
      [c, ma / (ma + mc), -1],
    ] as const) {
      const k = share * (p.id === this.state.controlledId ? P.chargeHuman : 1)
      const slow = 1 - P.chargeSlow * k * DT
      p.vel = {
        x: p.vel.x * slow + sign * n.x * P.chargePush * k * DT,
        y: p.vel.y * slow + sign * n.y * P.chargePush * k * DT,
      }
    }
    return false
  }

  /**
   * Away from the ball: `blocker` in the way of `runner` slows him; stepping into him (faster than
   * `PHYSICAL.blockStep`, slower than the runner) is now and then a blocking foul. Standing: a screen.
   */
  private blocking(runner: PlayerState, blocker: PlayerState, fresh: boolean): boolean {
    const P = PHYSICAL
    const v = len(runner.vel)
    if (v < P.blockSpeed || len(blocker.vel) >= v) return false
    const dir = { x: runner.vel.x / v, y: runner.vel.y / v }
    const rel = sub(blocker.pos, runner.pos)
    if (rel.x * dir.x + rel.y * dir.y < P.blockAhead) return false
    const slow = 1 - P.blockSlow * DT
    runner.vel = { x: runner.vel.x * slow, y: runner.vel.y * slow }
    const step = -(blocker.vel.x * dir.x + blocker.vel.y * dir.y)
    if (!fresh || step <= P.blockStep || this.inOwnPenaltyArea(blocker, runner.pos)) return false
    return this.tryFoul(blocker, runner, P.blockFoul, 0, true)
  }

  /** The man on the back of a carrier pulling away holds him: slows him, and held on long, a foul. */
  private holding(carrier: PlayerState, def: PlayerState, key: number, d: number): boolean {
    const P = PHYSICAL
    const away = d > 1e-6 ? { x: (carrier.pos.x - def.pos.x) / d, y: (carrier.pos.y - def.pos.y) / d } : null
    const pulling = away ? carrier.vel.x * away.x + carrier.vel.y * away.y : 0
    if (!away || d > P.holdReach || this.behindness(def, carrier) < P.behind || pulling < P.holdSpeed) {
      this.holdTimes.delete(key)
      return false
    }
    const f = P.holdSlow * (carrier.id === this.state.controlledId ? P.holdHuman : 1) * DT
    carrier.vel = { x: carrier.vel.x - away.x * pulling * f, y: carrier.vel.y - away.y * pulling * f }
    const t = (this.holdTimes.get(key) ?? 0) + DT
    this.holdTimes.set(key, t)
    if (t < P.holdAfter || this.inOwnPenaltyArea(def, carrier.pos)) return false
    if (!this.tryFoul(def, carrier, rateToChance(P.holdFoulRate, DT), 0, true)) return false
    this.holdTimes.delete(key)
    return true
  }

  /**
   * A foul in a challenge with this chance: a direct free kick to the fouled player's team where it
   * happened, counted in the offender's accumulated fouls. In the offender's own penalty area it is a
   * penalty; from the team's sixth foul in a half on, a DFKSAF (`dfksafSpot`). None in a Lab drill.
   */
  private tryFoul(
    o: PlayerState,
    victim: PlayerState,
    chance: number,
    caution = 0,
    physical = false,
  ): boolean {
    const s = this.state
    if (s.drill || !this.rng.chance(chance)) return false
    const count = ++s.accumulatedFouls[o.team]
    let spot = this.freeKickSpot(o.team, victim.pos)
    let kick: PenaltyKind | undefined
    if (this.inOwnPenaltyArea(o, victim.pos)) {
      kick = 'penalty'
      spot = markSpot(s, o.team, COURT.penaltyMark)
    } else if (count > PENALTY_KICK.accumulatedBeforeDfksaf) {
      kick = 'dfksaf'
      spot = dfksafSpot(s, o.team, spot)
    }
    o.action = 'none'
    let card =
      this.cardFor(o, victim, kick, physical) ??
      (caution > 0 && this.rng.chance(caution) ? 'yellow' : undefined)
    const secondYellow = card === 'yellow' && o.yellowCards >= 1
    if (secondYellow) card = 'red'
    // (Never below the minimum on the court: then a caution only.)
    if (card === 'red' && onCourt(s, o.team) <= CARDS.minOnCourt) card = secondYellow ? undefined : 'yellow'
    if (card === 'yellow') o.yellowCards++
    // A hard foul knocks him down, a lesser one off balance; a light one neither.
    const severity =
      this.behindness(o, victim) +
      FALL.offenderSpeed * clamp(len(o.vel) / 6, 0, 1) +
      FALL.victimSpeed * clamp(len(victim.vel) / 6, 0, 1) +
      (card ? FALL.card : 0)
    if (severity >= FALL.stumbleAt) {
      victim.action = severity >= FALL.fallAt ? 'fall' : 'stumble'
      victim.actionTime = 0
      victim.buffered = null
    }
    this.emit({
      type: 'Foul',
      tick: s.tick,
      offenderId: o.id,
      fouledId: victim.id,
      team: o.team,
      spot,
      count,
      ...(kick ? { kick } : {}),
      ...(card ? { card } : {}),
      ...(card === 'red' && secondYellow ? { secondYellow } : {}),
    })
    this.beginRestart('freeKick', victim.team, spot, false, true, kick)
    if (card === 'red') this.sendOff(o)
    return true
  }

  /**
   * The card for a foul (`CARDS`), without a random draw: denying an obvious goal-scoring opportunity
   * outside the own area (the offender's team has nobody else goal-side of the fouled player, close in
   * and central) is a sending-off, inside the area a caution (the penalty is given); a last man
   * stopping a promising attack or a reckless challenge from behind is a caution. Keepers: none.
   */
  private cardFor(
    o: PlayerState,
    victim: PlayerState,
    kick: PenaltyKind | undefined,
    physical = false,
  ): CardKind | undefined {
    const s = this.state
    if (o.role === 'GK') return undefined
    const dir = s.teams[o.team].attackDir
    const goal = { x: 0, y: -dir * COURT.halfLength }
    const toGoal = dist(victim.pos, goal)
    const covered = s.players.some(
      (t) =>
        t.team === o.team &&
        t.role !== 'GK' &&
        t.id !== o.id &&
        !t.offCourt &&
        t.pos.y * dir < victim.pos.y * dir,
    )
    if (!covered && toGoal < CARDS.dogsoDistance && Math.abs(victim.pos.x) < CARDS.dogsoWidth)
      return kick === 'penalty' ? 'yellow' : 'red'
    if (!covered && toGoal < CARDS.promisingDistance) return 'yellow'
    // (A push, a block or holding is not a reckless challenge: no caution for being behind him.)
    if (!physical && this.behindness(o, victim) >= CARDS.recklessBehind) return 'yellow'
    return undefined
  }

  /** Sent off: off the court by the bench; his team plays short (`updateShortHanded`). */
  private sendOff(p: PlayerState): void {
    const s = this.state
    p.sentOff = true
    p.offCourt = true
    p.leaving = null
    s.substitutions = s.substitutions.filter((o) => o.outId !== p.id)
    p.buffered = null
    p.aiMarkId = null
    if (s.ball.ownerId === p.id) {
      s.ball.ownerId = null
      s.ball.inHands = false
    }
    // Two official minutes, scaled to the half length played (2 min of a 20-min half; the user, 2026-12-07).
    const remaining =
      CARDS.reductionSeconds * (s.rules.halfLength > 0 ? s.rules.halfLength / OFFICIAL_HALF : 1)
    s.shortHanded.push({ team: p.team, playerId: p.id, remaining })
    this.parkSentOff()
    if (s.controlledId === p.id) {
      const next = s.players
        .filter((q) => q.team === p.team && !q.offCourt && q.role !== 'GK')
        .sort((a, b) => dist(a.pos, s.ball.pos) - dist(b.pos, s.ball.pos))[0]
      if (next) this.setControlled(next.id)
    }
    // (Nobody keeps marking him.)
    for (const q of s.players) if (q.aiMarkId === p.id) q.aiMarkId = null
  }

  /** Sent-off players stand by the bench, out of everybody's way (whatever moved them this tick). */
  private parkSentOff(): void {
    const s = this.state
    for (const p of s.players) {
      if (!p.sentOff) continue
      const k = s.shortHanded.findIndex((h) => h.playerId === p.id)
      p.pos = {
        x: CARDS.benchX - Math.max(0, k) * 0.8,
        y: -s.teams[p.team].attackDir * CARDS.benchY,
      }
      p.vel = { x: 0, y: 0 }
      p.moveIntent = { x: 0, y: 0 }
      p.faceTarget = null
      p.facing = 0
      p.sprint = false
      p.sole = false
      p.action = 'none'
      p.aiTarget = { ...p.pos }
    }
  }

  /** The two minutes of a sending-off run in playing time; then the team is complete again. */
  private updateShortHanded(): void {
    const s = this.state
    for (const h of [...s.shortHanded]) {
      h.remaining -= DT
      if (h.remaining <= 0) this.completeTeam(h)
    }
  }

  /**
   * A goal: the team that conceded, if it was playing with fewer players than the scorers, is
   * completed again (its oldest sending-off). Not when both are short by as many (Law 3).
   */
  private goalAgainstShortTeam(conceding: TeamId): void {
    const s = this.state
    if (onCourt(s, conceding) >= onCourt(s, (1 - conceding) as TeamId)) return
    const h = s.shortHanded.find((x) => x.team === conceding)
    if (h) this.completeTeam(h)
  }

  /**
   * The team plays complete again: a substitute from the bench takes the sent-off player's court slot
   * at the substitution zone; the sent-off player is out of the match (`dismissed`). With no outfield
   * player left on the bench the same person comes back (a fallback only).
   */
  private completeTeam(h: ShortHanded): void {
    const s = this.state
    s.shortHanded = s.shortHanded.filter((x) => x !== h)
    const p = this.player(h.playerId)
    p.sentOff = false
    p.offCourt = false
    const bench = s.bench[p.team]
    const k = bench.findIndex((e) => e.profile.position !== 'GK')
    if (k >= 0) {
      const e = bench.splice(k, 1)[0]!
      s.dismissed.push(p.profile)
      s.substitutions = s.substitutions.filter((o) => o.inProfileId !== e.profile.id)
      p.profile = e.profile
      p.yellowCards = e.yellowCards
      p.stamina = e.stamina
      p.shift = e.shift
    } else p.yellowCards = 0
    this.placeAtZone(p)
    this.emit({ type: 'PlayerReturned', tick: s.tick, playerId: p.id, team: p.team })
  }

  /**
   * Stamina (7.6), per second of real time: in open play a sprint drains it most and a run less, a
   * jog, a walk or standing gives some back, as does every stoppage; the endurance attribute scales
   * the drain. Keepers hardly tire. Substitutes on the bench recover quickly. No change in a Lab drill.
   */
  private updateStamina(): void {
    const s = this.state
    if (s.drill) return
    const live = s.phase === 'play'
    // Shift stamina goes by the official (shown) clock.
    const official = s.rules.halfLength > 0 ? OFFICIAL_HALF / s.rules.halfLength : 1
    for (const p of s.players) {
      if (p.offCourt) continue
      const speed = len(p.vel)
      let d: number = STAMINA.recover
      let ds: number = SHIFT.recover
      if (live) {
        const endurance = attr(p.profile.attributes.stamina, STAMINA.endurance[0], STAMINA.endurance[1])
        const keeper = p.role === 'GK' ? STAMINA.keeper : 1
        const sprinting = p.sprint && speed > STAMINA.sprintSpeed
        if (sprinting) d = -STAMINA.sprint * endurance * keeper
        else if (speed > STAMINA.runSpeed) d = -STAMINA.run * endurance * keeper
        ds =
          -(sprinting ? SHIFT.sprint : speed > STAMINA.runSpeed ? SHIFT.run : SHIFT.play) * endurance * keeper
      }
      // The human's sprint button: the shift meter far dearer, by the shown clock (`HUMAN_SPRINT_COST`).
      // (Only while he himself steers with it held: not the AI running him to meet a pass.)
      if (
        live &&
        p.id === s.controlledId &&
        p.team === s.humanTeam &&
        this.humanSprintHeld &&
        speed > STAMINA.runSpeed
      ) {
        // (A half-pressed trigger costs in proportion, X1.4.)
        const amount = p.sprintAmount ?? 1
        d =
          -HUMAN_SPRINT_COST.stamina *
          amount *
          attr(p.profile.attributes.stamina, STAMINA.endurance[0], STAMINA.endurance[1])
        ds = -HUMAN_SPRINT_COST.shift * amount
      }
      p.stamina = clamp(p.stamina + d * DT, STAMINA.min, 1)
      p.shift = clamp(p.shift + ds * official * DT, SHIFT.min, 1)
    }
    for (const b of s.bench)
      for (const e of b) {
        e.stamina = Math.min(1, e.stamina + STAMINA.bench * DT)
        e.shift = Math.min(1, e.shift + SHIFT.bench * official * DT)
      }
  }

  // ---------------------------------------------------------------- substitutions (7.5)

  /** The middle of a team's substitution zone, just outside the bench-side touch line. */
  private zonePoint(team: TeamId, outside: number): Vec2 {
    const z = GAME_RULES.court.substitutionZone
    return {
      x: -COURT.halfWidth - outside,
      y: -this.state.teams[team].attackDir * (z.fromHalfway + z.length / 2),
    }
  }

  /** A player coming on: at his zone on the court, facing across it. */
  private placeAtZone(p: PlayerState): void {
    p.pos = this.zonePoint(p.team, -0.4)
    p.vel = { x: 0, y: 0 }
    p.facing = 0
    p.aiTarget = { ...p.pos }
    p.action = 'none'
  }

  /**
   * Order a flying substitution (`Substitute` command). Refused for a keeper (outfield substitutions
   * only for now), a player off the court or already being replaced, a substitute not on this team's
   * bench, a keeper substitute, or one already ordered.
   */
  private orderSubstitution(team: TeamId, outId: number, inProfileId: number): void {
    const s = this.state
    const p = s.players[outId]
    if (!p || p.team !== team || p.role === 'GK' || p.offCourt || p.leaving !== null) return
    const e = s.bench[team].find((b) => b.profile.id === inProfileId)
    if (!e || e.profile.position === 'GK') return
    if (s.substitutions.some((o) => o.outId === outId || o.inProfileId === inProfileId)) return
    s.substitutions.push({ team, outId, inProfileId })
  }

  /**
   * Ordered substitutions begin once the player is free to go (not on the ball, not taking a restart,
   * not down after a foul): he is out of play and walks off to his zone (`walkOffSubstituted`).
   */
  private updateSubstitutions(): void {
    const s = this.state
    if (s.phase !== 'play' && s.phase !== 'restart' && s.phase !== 'goal') return
    for (const o of [...s.substitutions]) {
      const p = this.player(o.outId)
      const r = s.restart
      // A player to be replaced does not take the restart: the nearest team-mate goes instead (with
      // nobody else free, as in a whole-line change, the substitute comes on and takes it).
      if (r && r.takerId === p.id && !r.ready && s.phase === 'restart') this.handOverRestart(r)
      if (s.ball.ownerId === p.id || (r?.ready && r.takerId === p.id) || p.action === 'fall') continue
      s.substitutions = s.substitutions.filter((x) => x !== o)
      p.leaving = o.inProfileId
      p.offCourt = true
      p.buffered = null
      p.aiMarkId = null
      for (const q of s.players) if (q.aiMarkId === p.id) q.aiMarkId = null
      if (s.controlledId === p.id) {
        const next = s.players
          .filter((q) => q.team === p.team && !q.offCourt && q.role !== 'GK')
          .sort((a, b) => dist(a.pos, s.ball.pos) - dist(b.pos, s.ball.pos))[0]
        if (next) this.setControlled(next.id)
      }
    }
  }

  /** Outfield players free to take a restart: on the court, not being replaced, not ordered off. */
  private freeTakers(team: TeamId): PlayerState[] {
    const s = this.state
    return s.players.filter(
      (p) =>
        p.team === team &&
        p.role !== 'GK' &&
        !p.offCourt &&
        p.action !== 'fall' &&
        !s.substitutions.some((o) => o.outId === p.id),
    )
  }

  /** The restart taker is being replaced: the team-mate nearest the ball takes over (keeper restarts excepted). */
  private handOverRestart(r: RestartInfo): void {
    const s = this.state
    if (r.type === 'goalClearance') return
    const spot = restartTakerSpot(s, r)
    const free = this.freeTakers(r.team)
    // (A kick-off is the pivot's, as when it was given: see `kickoffRole` for the shape.)
    const next =
      (r.type === 'kickoff' ? free.find((p) => p.role === 'PIVOT') : undefined) ??
      free.sort((a, b) => estimateTimeToReach(a, spot) - estimateTimeToReach(b, spot))[0]
    if (!next) return
    r.takerId = next.id
    if (r.team === s.humanTeam) this.setControlled(next.id)
  }

  /** The team is tiring: an outfield player with a red meter, or the line's average shift yellow. */
  private teamTired(team: TeamId): boolean {
    const out = this.state.players.filter((p) => p.team === team && p.role !== 'GK' && !p.offCourt)
    if (!out.length) return false
    const avgShift = out.reduce((a, p) => a + p.shift, 0) / out.length
    return out.some((p) => isRed(p.stamina, p.shift)) || avgShift < TIRED.shift.yellow
  }

  /** The team's substitutions under way (players walking off) are done. */
  private substitutionsDone(team: TeamId): boolean {
    return !this.state.players.some((p) => p.team === team && p.leaving !== null && !p.sentOff)
  }

  /** Players being replaced jog to their zone; there the substitute takes the slot. */
  private walkOffSubstituted(): void {
    const s = this.state
    for (const p of s.players) {
      if (p.leaving === null || p.sentOff) continue
      const target = this.zonePoint(p.team, SUBSTITUTION.exitDepth)
      const to = sub(target, p.pos)
      if (len(to) < SUBSTITUTION.arrive) {
        this.completeSubstitution(p)
        continue
      }
      p.moveIntent = normalize(to)
      // With the ball in play (the clock running) he runs off; at a stoppage he jogs (the user, 2026-12-07).
      p.sprint = s.phase === 'play'
      p.sole = false
      p.faceTarget = null
    }
  }

  /** The substitute comes on in the slot; the player going off goes to the bench in his place. */
  private completeSubstitution(p: PlayerState): void {
    const s = this.state
    const bench = s.bench[p.team]
    const k = bench.findIndex((e) => e.profile.id === p.leaving)
    p.leaving = null
    p.offCourt = false
    if (k < 0) return
    const e = bench[k]!
    const out = p.profile
    bench[k] = { profile: out, yellowCards: p.yellowCards, stamina: p.stamina, shift: p.shift }
    p.profile = e.profile
    p.yellowCards = e.yellowCards
    p.stamina = e.stamina
    p.shift = e.shift
    p.tackleStreak = 0
    this.placeAtZone(p)
    // The team's restart not yet taken: the man now nearest the ball takes it (the one picked before may
    // have been far away while the change was made; a penalty's taker stays).
    const r = s.restart
    if (s.phase === 'restart' && r && r.team === p.team && !r.ready && !r.kick) this.handOverRestart(r)
    // The substitute is the restart taker (a whole-line change): the human controls him again.
    if (s.restart?.takerId === p.id && p.team === s.humanTeam) this.setControlled(p.id)
    this.emit({
      type: 'Substitution',
      tick: s.tick,
      team: p.team,
      playerId: p.id,
      inProfileId: e.profile.id,
      outProfileId: out.id,
    })
  }

  /** At the break every substitution ordered or under way is done at once. */
  private completeAllSubstitutions(): void {
    const s = this.state
    for (const o of [...s.substitutions]) {
      const p = this.player(o.outId)
      s.substitutions = s.substitutions.filter((x) => x !== o)
      if (!p.offCourt) p.leaving = o.inProfileId
    }
    for (const p of s.players) if (p.leaving !== null) this.completeSubstitution(p)
  }

  private beginRestart(
    type: RestartType,
    team: TeamId,
    spot: Vec2,
    ballInFlight = false,
    direct = false,
    kick?: PenaltyKind,
  ): void {
    const s = this.state
    const b = s.ball
    s.phase = 'restart'
    s.phaseTimer = 0
    b.ownerId = null
    if (ballInFlight) {
      b.mode = 'free'
    } else {
      this.placeBall(spot)
    }
    b.intendedReceiverId = null
    b.isShot = false
    b.blockedTouchId = null
    b.inHands = false
    b.handsTimer = 0
    s.indirectKickBy = null
    s.clearance = null
    let taker: PlayerState
    // (A whole-line change under way: nobody of the team on the court to take it. The substitutes come
    // on at once; before, the restart was left without a taker and the match crashed.)
    if (!s.players.some((p) => p.team === team && p.role !== 'GK' && !p.offCourt))
      for (const p of s.players) if (p.team === team && p.leaving !== null) this.completeSubstitution(p)
    const teamPlayers = s.players.filter((p) => p.team === team && !p.offCourt)
    if (type === 'goalClearance') taker = teamPlayers.find((p) => p.role === 'GK')!
    else if (type === 'kickoff')
      taker = teamPlayers.find((p) => p.role === 'PIVOT') ?? teamPlayers.find((p) => p.role !== 'GK')!
    else {
      // A player ordered off (tired) is not picked when a team-mate is free.
      const free = this.freeTakers(team)
      const outfield = teamPlayers.filter((p) => p.role !== 'GK')
      // (Training drills leave a team only its keeper on the court: he takes it.)
      taker = (free.length ? free : outfield.length ? outfield : teamPlayers).reduce((best, p) =>
        estimateTimeToReach(p, spot) < estimateTimeToReach(best, spot) ? p : best,
      )
    }
    s.restart = {
      type,
      team,
      spot: { ...spot },
      takerId: taker.id,
      timer: 0,
      ready: false,
      readyTimer: 0,
      ballPlaced: !ballInFlight,
      aimDir: restartInward(s, { type, spot, team }),
      ...(direct ? { direct: true } : {}),
      ...(kick ? { kick } : {}),
      ...(type === 'freeKick' && !kick && this.teamTired(team) ? { wait: SUBSTITUTION.tiredWait } : {}),
    }
    for (const p of s.players) p.buffered = null
    if (team === s.humanTeam) this.setControlled(taker.id)
    if (type !== 'kickoff')
      this.emit({ type: 'BallOut', tick: s.tick, restart: type, team, spot: { ...spot } })
  }

  /**
   * Match clock. Effective time runs only in open play; a running clock also runs through stoppages.
   * When a half expires play stops at the siren (the ball runs on loose): half-time (ends switch, the other team kicks off the
   * second half) or full time. Returns true when this tick was consumed by a break.
   */
  private updateClock(): boolean {
    const s = this.state
    if (s.phase === 'halftime') {
      s.phaseTimer += DT
      this.walkOff()
      this.updateBall() // (the loose ball runs out; no contacts outside open play)
      // (Not before they have walked off: the half-time screen comes after that.)
      if (s.phaseTimer >= Math.max(s.rules.halftimeBreak, BREAK.walkOff + 0.3)) this.startSecondHalf()
      return true
    }
    const running = s.rules.effectiveClock ? s.phase === 'play' : true
    if (running) s.clock = Math.max(0, s.clock - DT)
    if (s.clock > 0) return false
    const score: [number, number] = [s.score[0], s.score[1]]
    // Play goes on right up to the siren: the ball is not lifted away, it just runs on loose (nobody
    // plays it any more; the next kick-off places it again).
    const b = s.ball
    if (b.mode !== 'dead') {
      b.ownerId = null
      b.inHands = false
      b.mode = 'free'
    }
    s.restart = null
    s.celebration = null
    s.phaseTimer = 0
    for (const p of s.players) p.buffered = null
    if (s.half === 1) {
      s.phase = 'halftime'
      this.emit({ type: 'HalfTime', tick: s.tick, score })
    } else {
      s.phase = 'fulltime'
      this.emit({ type: 'MatchFinished', tick: s.tick, score })
    }
    return true
  }

  /**
   * After the end-of-time siren at the end of a half or the match: everybody jogs off the court at the halfway
   * line on the bench side and waits in a short line of his team there (beyond the run-off bounds, so
   * moved here directly rather than by the player physics).
   */
  private walkOff(): void {
    const standing = this.state.phaseTimer < BREAK.stand // the siren first: everybody pulls up
    for (const p of this.state.players) {
      if (p.sentOff) continue // (already off, by the bench)
      if (standing) {
        const dv = clampLen({ x: -p.vel.x, y: -p.vel.y }, BREAK.stop * DT)
        p.vel = { x: p.vel.x + dv.x, y: p.vel.y + dv.y }
        p.pos = { x: p.pos.x + p.vel.x * DT, y: p.pos.y + p.vel.y * DT }
        p.moveIntent = { x: 0, y: 0 }
        p.sprint = false
        p.action = 'none'
        continue
      }
      const k = p.id % 5
      // (Each team on its own side of the timekeepers' table, in front of the benches.)
      const target = { x: BREAK.exitX - (k % 2) * 0.7, y: (p.team === 0 ? -1 : 1) * (2.2 + k * 0.6) }
      const to = sub(target, p.pos)
      const d = len(to)
      // (A man from the far corner a little quicker, so everybody is off when the break screen comes.)
      const left = Math.max(0.5, BREAK.walkOff - 0.6 - this.state.phaseTimer)
      const pace = Math.min(BREAK.jogSpeed * 1.25, Math.max(BREAK.jogSpeed, d / left))
      const want = d > 0.05 ? Math.min(pace, d * 2) : 0
      const goal = d > 0.05 ? { x: (to.x / d) * want, y: (to.y / d) * want } : { x: 0, y: 0 }
      const dv = clampLen(sub(goal, p.vel), BREAK.accel * DT)
      p.vel = { x: p.vel.x + dv.x, y: p.vel.y + dv.y }
      p.pos = { x: p.pos.x + p.vel.x * DT, y: p.pos.y + p.vel.y * DT }
      if (len(p.vel) > 0.4) p.facing = Math.atan2(p.vel.y, p.vel.x)
      else p.facing = 0 // waiting there, facing the court
      p.moveIntent = { x: 0, y: 0 }
      p.sprint = false
      p.sole = false
      p.faceTarget = null
      p.action = 'none'
    }
  }

  /** Second half: teams switch ends; the team that did not kick off the first half kicks off. */
  private startSecondHalf(): void {
    const s = this.state
    for (const t of s.teams) t.attackDir = t.attackDir === 1 ? -1 : 1
    s.half = 2
    s.clock = s.rules.halfLength
    this.completeAllSubstitutions()
    // (The break: everybody gets some of his legs back.)
    for (const p of s.players) p.stamina = Math.min(1, p.stamina + STAMINA.halftime)
    for (const b of s.bench) for (const e of b) e.stamina = Math.min(1, e.stamina + STAMINA.halftime)
    // A full rest for the shift at the break.
    for (const p of s.players) p.shift = 1
    for (const b of s.bench) for (const e of b) e.shift = 1
    s.accumulatedFouls = [0, 0] // (accumulated fouls are counted per half)
    s.possessionTeam = null
    this.setupKickoff(s.firstKickoffTeam === 0 ? 1 : 0)
    this.emit({ type: 'SecondHalfStarted', tick: s.tick })
  }

  /** Kick-off only with the keepers back by their goals (after a celebration). */
  private keepersHome(): boolean {
    const s = this.state
    return s.players.every(
      (p) => p.role !== 'GK' || -p.pos.y * s.teams[p.team].attackDir > COURT.halfLength - 5,
    )
  }

  /** No celebration on, or the whole team has been together long enough (or somebody never came). */
  private celebrationOver(): boolean {
    const s = this.state
    const c = s.celebration
    if (!c) return true
    if (
      c.since === null &&
      s.players.every((p) => p.team !== c.team || p.offCourt || dist(p.pos, c.spot) < 2.6)
    )
      c.since = s.phaseTimer
    return (
      s.phaseTimer >= RESTART.celebrateMax ||
      (c.since !== null && s.phaseTimer - c.since >= RESTART.celebrateTogether)
    )
  }

  private updatePhase(): void {
    const s = this.state
    s.phaseTimer += DT
    if (s.phase === 'goal' && s.phaseTimer >= RESTART.celebrationTime && this.celebrationOver()) {
      s.celebration = null
      const scoredAgainst =
        s.ball.pos.y > 0 ? (s.teams[0].attackDir === 1 ? 1 : 0) : s.teams[0].attackDir === 1 ? 0 : 1
      this.beginRestart('kickoff', scoredAgainst as TeamId, { x: 0, y: 0 })
      return
    }
    if (s.phase !== 'restart' || !s.restart) return
    const r = s.restart
    r.timer += DT
    if (!r.ballPlaced) {
      const speed = Math.hypot(s.ball.vel.x, s.ball.vel.y, s.ball.vz)
      const settled = speed < RESTART.outSettledSpeed && s.ball.z < 0.05
      if (r.timer >= RESTART.outFlightMax || (r.timer >= RESTART.outFlightMin && settled)) {
        // Goal clearance: if the ball came back into the keeper's area, that ball is used where it
        // stopped (the keeper fetches it) instead of a new ball appearing on the spot.
        const taker = this.player(r.takerId)
        const b = s.ball
        if (
          r.type === 'goalClearance' &&
          Math.abs(b.pos.x) < COURT.halfWidth &&
          this.inOwnPenaltyArea(taker, b.pos)
        ) {
          const dir = s.teams[taker.team].attackDir
          r.spot = { x: b.pos.x, y: dir * Math.max(dir * b.pos.y, -COURT.halfLength + 0.3) }
        }
        this.placeBall(r.spot)
        r.ballPlaced = true
      }
    }
    if (r.ready) {
      r.readyTimer += DT
      if (
        (r.type === 'kickIn' || r.type === 'corner' || r.type === 'freeKick') &&
        !r.kick && // (no four-second limit at a penalty or DFKSAF)
        !r.runUp && // (the run-up to the kick under way)
        r.readyTimer >= RESTART.kickTimeLimit
      ) {
        // Four-second rule: kick-in to the opponents, or a goal clearance after a late corner; a
        // late free kick becomes an indirect free kick to the opponents from the same spot.
        const other: TeamId = r.team === 0 ? 1 : 0
        this.emit({ type: 'RestartTimeout', tick: s.tick, restart: r.type, team: r.team })
        if (r.type === 'kickIn') this.beginRestart('kickIn', other, r.spot)
        else if (r.type === 'freeKick') this.beginRestart('freeKick', other, r.spot)
        else
          this.beginRestart('goalClearance', other, {
            x: 0,
            y: Math.sign(r.spot.y) * (COURT.halfLength - 1.2),
          })
      }
      return
    }
    const taker = this.player(r.takerId)
    // Human taker with no input walks to the ball automatically.
    const takerSpot = restartTakerSpot(s, r)
    // At the kick-off the human taker's movement is not his own: he goes to the ball and stays there
    // (the direction keys only aim once he is at it).
    if (r.type === 'kickoff' && taker.id === s.controlledId && dist(taker.pos, takerSpot) <= 0.15) {
      taker.moveIntent = { x: 0, y: 0 }
      taker.sprint = false
    }
    // At a goal clearance the keeper goes to the ball on his own: the player has him once it is in his
    // hands (the user, 2026-12-16: he could be walked about without it).
    const keeperWalk = r.type === 'goalClearance' && taker.id === s.controlledId
    if (keeperWalk) {
      taker.moveIntent = { x: 0, y: 0 }
      taker.sprint = false
    }
    // (A tired team's free-kick taker holds back first: `r.wait`.)
    const holding = r.wait !== undefined && r.timer < r.wait
    if (
      taker.id === s.controlledId &&
      !holding &&
      (r.type === 'kickoff' || keeperWalk || len(taker.moveIntent) < 0.1) &&
      dist(taker.pos, takerSpot) > 0.15
    ) {
      const to = sub(routeAroundGoals(taker.pos, takerSpot), taker.pos)
      const n = normalize(to)
      const m = clamp(len(to) / 1.2, 0.3, 1)
      taker.moveIntent = { x: n.x * m, y: n.y * m }
      // Approach the ball facing the court (a keeper does not turn his back to play).
      if (dist(taker.pos, takerSpot) < 3) taker.faceTarget = addScaled(r.spot, restartInward(s, r), 4)
    }
    if (r.type === 'kickoff') this.returnToKickoffPositions()
    const minDelay = r.type === 'kickoff' ? 1.4 : RESTART.minRestartDelay
    const positionsOk = r.kick
      ? this.kickPositionsLegal(r) || r.timer >= PENALTY_KICK.setupMax
      : r.type !== 'kickoff' || (this.kickoffPositionsLegal() && this.keepersHome())
    // (Not at a goal clearance: the ball is the keeper's, whose four seconds run whatever the bench does.)
    const subsDone =
      r.type === 'goalClearance' || this.substitutionsDone(r.team) || r.timer >= SUBSTITUTION.restartWait
    if (r.ballPlaced && subsDone && r.timer >= minDelay && positionsOk && dist(taker.pos, takerSpot) < 0.3) {
      s.ball.mode = 'free'
      taker.touchCooldown = 0
      if (r.type === 'goalClearance') {
        // The keeper restarts by gathering the ball and distributing it. He picks it up facing the
        // court (not his own goal, whatever way he walked to the ball), ball in his hands in front.
        s.phase = 'play'
        s.restart = null
        taker.facing = s.teams[taker.team].attackDir === 1 ? Math.PI / 2 : -Math.PI / 2
        taker.faceTarget = null
        this.giveBall(taker)
        s.ball.inHands = true
        s.ball.pos = addScaled(taker.pos, fromAngle(taker.facing), HANDS.forward)
        s.ball.z = HANDS.height
        s.ball.vz = 0
        taker.aiHoldTimer = 0.1
        s.clearance = { team: taker.team, released: false, spot: { ...r.spot } }
        this.emit({ type: 'PlayResumed', tick: s.tick })
      } else {
        // Kick-in / corner / kick-off: the taker is at the ball; play resumes with the kick.
        r.ready = true
        r.readyTimer = 0
        this.giveBall(taker)
        taker.aiHoldTimer = 0
      }
    }
  }

  /**
   * Kick-off positions: every player in their own half, and the defending team outside the centre
   * circle. Players on their way back to their places may run through the circle (the user,
   * 2026-12-21), but nobody may cross into the opponent half, nor the human steer a man of the other
   * team from his own half into the circle, while the kick-off is pending.
   */
  private enforceKickoffPositions(prev: { x: number; y: number }[]): void {
    const s = this.state
    const r = s.restart
    if (!r) return
    const circle = COURT.centerCircleRadius + PLAYER.radius
    for (const p of s.players) {
      const dir = s.teams[p.team].attackDir
      const was = prev[p.id]!
      // Own-half line (the taker may stand on the centre spot).
      if (p.id === r.takerId && Math.hypot(p.pos.x - r.spot.x, p.pos.y - r.spot.y) < 0.6) continue
      const limit = p.id === r.takerId ? 0.05 : -PLAYER.radius
      if (dir * p.pos.y > limit && dir * was.y <= limit + 1e-9) {
        p.pos = { x: p.pos.x, y: dir * limit }
        if (dir * p.vel.y > 0) p.vel = { x: p.vel.x, y: 0 }
      }
      const steered = p.id === s.controlledId && this.humanDir !== null && len(this.humanDir) > 0.1
      if (p.team !== r.team && steered && dir * was.y <= 0) {
        const d = Math.hypot(p.pos.x, p.pos.y)
        const dWas = Math.hypot(was.x, was.y)
        if (d < circle && dWas >= circle - 1e-9) {
          const k = circle / (d || 1)
          p.pos = d > 1e-6 ? { x: p.pos.x * k, y: p.pos.y * k } : { x: 0, y: -dir * circle }
        }
      }
    }
  }

  /**
   * Inside the keeper's own penalty area: 6 m quarter circles around the posts joined by a straight
   * line (the court markings), at the end the keeper's team defends.
   */
  inOwnPenaltyArea(p: PlayerState, pos: Vec2): boolean {
    const dir = this.state.teams[p.team].attackDir
    const depth = COURT.halfLength + dir * pos.y // distance in front of own goal line
    if (depth < -0.2 || Math.abs(pos.x) > COURT.halfWidth) return false
    const ax = Math.abs(pos.x)
    const r = COURT.penaltyAreaRadius
    return ax <= POST_X ? depth <= r : Math.hypot(ax - POST_X, Math.max(0, depth)) <= r
  }

  /**
   * Spot of an indirect free kick for an offence at `pos` by `offenders`: where it happened, but an
   * offence inside the offending team's penalty area is moved to the nearest point on the area line.
   */
  freeKickSpot(offenders: TeamId, pos: Vec2): Vec2 {
    const dir = this.state.teams[offenders].attackDir
    const goalY = -dir * COURT.halfLength
    const r = COURT.penaltyAreaRadius + 0.05
    const keeper = this.state.players.find((p) => p.team === offenders && p.role === 'GK')!
    let spot = { ...pos }
    if (this.inOwnPenaltyArea(keeper, pos)) {
      const ax = Math.abs(pos.x)
      if (ax <= POST_X) spot = { x: pos.x, y: goalY + dir * r }
      else {
        const c = { x: Math.sign(pos.x) * POST_X, y: goalY }
        let n = normalize(sub(pos, c))
        if (n.y * dir < 0) n = { x: Math.sign(pos.x), y: 0 }
        spot = addScaled(c, n, r)
      }
    }
    return {
      x: clamp(spot.x, -COURT.halfWidth + 0.3, COURT.halfWidth - 0.3),
      y: clamp(spot.y, -COURT.halfLength + 0.3, COURT.halfLength - 0.3),
    }
  }

  /** Goal clearance: inside the clearing team's own penalty area. */
  private inClearanceArea(pos: Vec2): boolean {
    const cl = this.state.clearance
    if (!cl) return false
    const keeper = this.state.players.find((q) => q.team === cl.team && q.role === 'GK')!
    return this.inOwnPenaltyArea(keeper, pos)
  }

  /** The released goal-clearance ball has left the penalty area: normal play from now on. */
  private updateClearance(): void {
    const s = this.state
    const cl = s.clearance
    if (!cl || s.phase !== 'play') return
    if (cl.released && !s.ball.inHands && !this.inClearanceArea(s.ball.pos)) s.clearance = null
  }

  /**
   * Kick-in, corner and free kick: opponents keep their distance from the ball until it is played —
   * also the human-controlled player, who is walked out of the circle and cannot step back in (he
   * would otherwise block the kick from right next to the ball).
   */
  private enforceRestartDistance(): void {
    const s = this.state
    // Goal clearance in progress (keeper has not released it): opponents — the human player as well
    // — are walked out of the penalty area; nobody may block the keeper's throw.
    const cl = s.clearance
    if (cl && !cl.released && s.phase === 'play') {
      for (const p of s.players) {
        if (p.team === cl.team || !this.inClearanceArea(p.pos)) continue
        const out = outsideClearanceArea(s, p.pos, cl.team)
        const off = sub(out, p.pos)
        const d = len(off)
        if (d < 1e-3) continue
        const n = normalize(off)
        p.pos = addScaled(p.pos, n, Math.min(d, 4 * DT))
        const inward = p.vel.x * n.x + p.vel.y * n.y
        if (inward < 0) p.vel = { x: p.vel.x - n.x * inward, y: p.vel.y - n.y * inward }
      }
    }
    const r = s.restart
    if (s.phase === 'restart' && r?.kick) {
      this.enforceKickPositions(r)
      return
    }
    if (s.phase !== 'restart' || !r || (r.type !== 'kickIn' && r.type !== 'corner' && r.type !== 'freeKick'))
      return
    const radius = RESTART.opponentDistance
    for (const p of s.players) {
      if (p.team === r.team || p.role === 'GK') continue
      if (dist(p.pos, r.spot) >= radius) continue
      // Out at walking pace, and no velocity towards the ball. Straight away from the ball, but never
      // over a touchline: a player behind a ball on the line (the taker whose four seconds ran out)
      // was pushed metres off the court and left standing there.
      const to = sub(restartRingSpot(p.pos, r.spot, radius, true), p.pos)
      const n = normalize(to)
      p.pos = addScaled(p.pos, n, Math.min(len(to), 4 * DT))
      const inward = p.vel.x * n.x + p.vel.y * n.y
      if (inward < 0) p.vel = { x: p.vel.x - n.x * inward, y: p.vel.y - n.y * inward }
    }
  }

  /**
   * Penalty and DFKSAF: everybody but the taker and the defending keeper is walked to the nearest
   * legal spot (behind the ball, outside the area, 5 m away); the keeper stays on his line at a
   * penalty and 5 m from the ball at a DFKSAF.
   */
  private enforceKickPositions(r: RestartInfo): void {
    const s = this.state
    for (const p of s.players) {
      if (p.id === r.takerId) continue
      let target: Vec2
      if (p.role === 'GK' && p.team !== r.team) {
        if (r.kick === 'penalty') target = penaltyKeeperSpot(s, r, p.pos)
        else {
          const d = dist(p.pos, r.spot)
          if (d >= PENALTY_KICK.distance) continue
          target = addScaled(r.spot, normalize(sub(p.pos, r.spot)), PENALTY_KICK.distance)
        }
      } else target = kickLegalSpot(s, r, p.pos)
      const to = sub(target, p.pos)
      const d = len(to)
      if (d < 1e-3) continue
      const n = normalize(to)
      p.pos = addScaled(p.pos, n, Math.min(d, 4 * DT))
      const inward = p.vel.x * n.x + p.vel.y * n.y
      if (inward < 0) p.vel = { x: p.vel.x - n.x * inward, y: p.vel.y - n.y * inward }
    }
  }

  /** Penalty and DFKSAF: everybody stands where `enforceKickPositions` puts him. */
  private kickPositionsLegal(r: RestartInfo): boolean {
    const s = this.state
    return s.players.every((p) => {
      if (p.id === r.takerId) return true
      if (p.role === 'GK' && p.team !== r.team)
        return r.kick === 'penalty'
          ? dist(p.pos, penaltyKeeperSpot(s, r, p.pos)) < 0.4
          : dist(p.pos, r.spot) >= PENALTY_KICK.distance - 0.2
      return kickPositionLegal(s, r, p.pos, 0.3)
    })
  }

  /** Put a (new) ball at rest on a restart spot. */
  private placeBall(spot: Vec2): void {
    const b = this.state.ball
    b.mode = 'dead'
    b.ownerId = null
    b.pos = { ...spot }
    b.z = 0
    b.vz = 0
    b.vel = { x: 0, y: 0 }
    b.spin = 0
    b.inHands = false
    b.keeperRetouchId = null
    b.lastKickerId = null
  }

  /** Is this player legally placed for the pending kick-off? */
  private kickoffPositionLegal(p: PlayerState): boolean {
    const s = this.state
    const r = s.restart
    if (!r) return true
    const dir = s.teams[p.team].attackDir
    // The taker stands at the ball on the centre spot, whichever side of the line they approached from.
    if (p.id === r.takerId && Math.hypot(p.pos.x - r.spot.x, p.pos.y - r.spot.y) < 0.6) return true
    if (dir * p.pos.y > 0) return false
    if (p.team !== r.team && Math.hypot(p.pos.x, p.pos.y) < COURT.centerCircleRadius) return false
    return true
  }

  /** True when all players are in their own half and the defending team is outside the centre circle. */
  private kickoffPositionsLegal(): boolean {
    return this.state.players.every((p) => this.kickoffPositionLegal(p))
  }

  /**
   * The human-controlled player is not moved by the AI. If they are out of position for the kick-off
   * and give no input, walk them back; after a grace period walk them back regardless, so the
   * kick-off can never be blocked forever. (AI players walk back through their own behaviour.)
   */
  private returnToKickoffPositions(): void {
    const s = this.state
    const r = s.restart
    if (!r || s.controlledId === null || s.controlledId === r.takerId) return
    const p = this.player(s.controlledId)
    if (this.kickoffPositionLegal(p)) {
      // (In his own half already: on to his place in the shape by himself, unless he is steered; before,
      // he was left standing by the halfway line at the circle, the user's video 2026-12-21.)
      if (len(p.moveIntent) > 0.1) return
      const spot = kickoffAnchor(s, p)
      if (dist(p.pos, spot) < 0.2) return
      const way = kickoffWay(s, p, spot)
      walkTo(p, way, dist(p.pos, spot) > 5)
      p.faceTarget = dist(p.pos, spot) < 3 ? s.ball.pos : null
      return
    }
    if (len(p.moveIntent) > 0.1 && r.timer < RESTART.kickoffGrace) return
    const dir = s.teams[p.team].attackDir
    const target = baseAnchor(kickoffRole(s, p), p.team === r.team ? 'kickoffOwn' : 'kickoffOpp', dir)
    const n = normalize(sub(routeAroundGoals(p.pos, kickoffWay(s, p, target)), p.pos))
    p.moveIntent = n
    p.sprint = true
  }

  // ---------------------------------------------------------------- player switching

  private setControlled(id: number): void {
    const s = this.state
    if (s.controlledId === id) return
    // (The keeper only in these cases; otherwise the computer plays him, `keeperControlAllowed`.)
    if (this.player(id).role === 'GK' && !this.keeperControlAllowed(this.player(id))) return
    if (s.controlledId !== null) {
      const prev = this.player(s.controlledId)
      prev.moveIntent = { x: 0, y: 0 }
      prev.sprint = false
      prev.sole = false
      prev.aiState = ''
    }
    s.controlledId = id
    // (Given our keeper with the stick held: that direction is ignored until let go.)
    this.staleStick =
      this.player(id).role === 'GK' && this.humanDir && len(this.humanDir) > 0.3 ? { ...this.humanDir } : null
    this.emit({ type: 'PlayerSwitched', tick: s.tick, playerId: id })
  }

  /** Manual switch: best time-to-ball, biased by stick direction; never the keeper or the current player. */
  private manualSwitch(dir: Vec2): void {
    const s = this.state
    if (s.humanTeam === null || s.switchCooldown > 0) return
    if (s.ball.ownerId !== null && s.ball.ownerId === s.controlledId) return
    const target = s.ball.ownerId !== null ? this.player(s.ball.ownerId).pos : s.ball.pos
    const hasDir = len(dir) > 0.3
    let best: PlayerState | null = null
    let bestScore = Infinity
    for (const p of s.players) {
      if (p.team !== s.humanTeam || p.role === 'GK' || p.offCourt || p.id === s.controlledId) continue
      let score = estimateTimeToReach(p, target)
      if (hasDir) {
        const to = normalize(sub(p.pos, this.player(s.controlledId ?? p.id).pos))
        score -= (to.x * dir.x + to.y * dir.y) * 0.8
      }
      if (score < bestScore) {
        bestScore = score
        best = p
      }
    }
    if (best) {
      this.setControlled(best.id)
      s.switchCooldown = PLAYER.switchCooldown
      s.autoSwitchHold = SWITCHING.manualHold
    }
  }

  /** True when the human team is without the ball (opponent possession, opponent restart, opponent loose ball). */
  private humanDefending(): boolean {
    const s = this.state
    const b = s.ball
    if (s.humanTeam === null) return false
    if (s.phase === 'restart') return s.restart !== null && s.restart.team !== s.humanTeam
    if (s.phase !== 'play') return false
    if (b.ownerId !== null) return this.player(b.ownerId).team !== s.humanTeam
    if (b.intendedReceiverId !== null && this.player(b.intendedReceiverId).team === s.humanTeam) return false
    return b.lastTouchTeam !== s.humanTeam
  }

  /**
   * Automatic defensive switching while defending (a manual switch pauses it; a cooldown stops flicker).
   * - `nearest`: control follows the defender best placed to stop the ball: nearest to where it is
   *   going, a defender left behind it (beaten) counting as further away.
   * - `assisted`: besides on their pass or on a lost ball, control moves once the controlled player has
   *   been beaten and a defender goal-side of the ball is clearly better placed.
   */
  private updateNearestDefenderSwitch(): void {
    const s = this.state
    const mode = s.control.defensiveSwitch
    if (mode === 'manual' || s.controlledId === null) return
    if (s.autoSwitchCooldown > 0 || s.autoSwitchHold > 0 || !this.humanDefending()) return
    if (s.phase === 'play' && !s.drill && this.looseForSwitch()) return
    const current = this.player(s.controlledId)
    if (current.action === 'tackle') return
    // A pass of theirs on its way: where it goes (the receiver); otherwise where the ball is going.
    const b = s.ball
    const to = b.ownerId === null && b.intendedReceiverId !== null ? this.player(b.intendedReceiverId) : null
    const mover = b.ownerId !== null ? this.player(b.ownerId) : null
    const vel = mover ? mover.vel : b.vel
    const target =
      to && to.team !== s.humanTeam
        ? to.pos
        : { x: b.pos.x + vel.x * SWITCHING.lead, y: b.pos.y + vel.y * SWITCHING.lead }
    const goal = { x: 0, y: -s.teams[s.humanTeam!].attackDir * COURT.halfLength }
    const ballToGoal = dist(b.pos, goal)
    // Their carrier running at our goal (the user, 2026-12-12: control came too late to stop a man
    // through or for the one covering): only a man goal-side of him can stop him, so a man level with
    // him or behind is beaten, and the goal-side men are judged by how near they are to his way to goal.
    const toGoal =
      ballToGoal > 0.1 ? { x: (goal.x - b.pos.x) / ballToGoal, y: (goal.y - b.pos.y) / ballToGoal } : null
    const attacking =
      mover !== null &&
      mover.team !== s.humanTeam &&
      toGoal !== null &&
      ballToGoal < SWITCHING.runAtGoal.within &&
      vel.x * toGoal.x + vel.y * toGoal.y > SWITCHING.runAtGoal.speed
    const ahead = (p: PlayerState) => (p.pos.x - b.pos.x) * toGoal!.x + (p.pos.y - b.pos.y) * toGoal!.y
    const beaten = (p: PlayerState) =>
      dist(p.pos, goal) > ballToGoal + 0.3 ||
      // (A man right on the ball, shoulder to shoulder, is in the fight for it: not beaten.)
      (attacking && ahead(p) < SWITCHING.runAtGoal.goalSide && dist(p.pos, b.pos) > SWITCHING.contestReach)
    const laneScore = (p: PlayerState) => {
      const a = Math.min(Math.max(ahead(p), 0), ballToGoal)
      const off = Math.hypot(p.pos.x - (b.pos.x + toGoal!.x * a), p.pos.y - (b.pos.y + toGoal!.y * a))
      return off + a * SWITCHING.runAtGoal.depthWeight
    }
    const score = (p: PlayerState) =>
      attacking
        ? beaten(p)
          ? SWITCHING.runAtGoal.beatenScore + dist(p.pos, target)
          : laneScore(p)
        : dist(p.pos, target) + (beaten(p) ? SWITCHING.beatenPenalty : 0)
    if (mode === 'assisted' && !beaten(current)) return
    const margin = mode === 'assisted' ? SWITCHING.assistedMargin : SWITCHING.nearestHysteresis
    let best: PlayerState | null = null
    let bestD = score(current) - margin
    for (const p of s.players) {
      if (p.team !== s.humanTeam || p.role === 'GK' || p.offCourt || p.id === current.id) continue
      if (mode === 'assisted' && beaten(p)) continue
      const d = score(p)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    if (best) {
      this.setControlled(best.id)
      s.autoSwitchCooldown = SWITCHING.autoCooldown
    }
  }

  /**
   * Nearest and assisted selection: a man of the human team fighting for the ball (in a duel for a
   * pass, racing an opponent to a loose ball, or right on their carrier) is the one controlled.
   */
  private switchToBallContest(): void {
    const s = this.state
    const b = s.ball
    if (s.control.defensiveSwitch === 'manual' || s.controlledId === null || s.humanTeam === null) return
    if (s.phase !== 'play' || s.drill || s.autoSwitchHold > 0 || s.autoSwitchCooldown > 0) return
    if (b.inHands || b.z > PLAYER.ballContactHeight) return
    const owner = b.ownerId !== null ? this.player(b.ownerId) : null
    if (owner?.team === s.humanTeam) return
    const ours = (p: PlayerState) => p.team === s.humanTeam && p.role !== 'GK' && !p.offCourt && !p.sentOff
    let fighter: PlayerState | null = null
    if (b.duel) {
      const d = [this.player(b.duel.receiverId), this.player(b.duel.defenderId)].find(ours)
      if (d) fighter = d
    } else {
      const reach = SWITCHING.contestReach
      const theirs = owner ?? s.players.find((p) => !ours(p) && p.role !== 'GK' && dist(p.pos, b.pos) < reach)
      if (!theirs || (!owner && len(b.vel) > SWITCHING.contestBallSpeed)) return
      for (const p of s.players)
        if (ours(p) && p.id !== b.contest?.loserId && dist(p.pos, b.pos) < reach)
          if (!fighter || dist(p.pos, b.pos) < dist(fighter.pos, b.pos)) fighter = p
    }
    if (!fighter || fighter.id === s.controlledId) return
    const current = this.player(s.controlledId)
    // (He is in it too: keep him.)
    if (dist(current.pos, b.pos) < dist(fighter.pos, b.pos) + 0.3 && !b.duel) return
    this.setControlled(fighter.id)
    s.autoSwitchCooldown = SWITCHING.autoCooldown
  }

  /**
   * Nearest and assisted, a loose ball (`SWITCHING.looseMargin`): the man of ours who gets to it first
   * is controlled; a ball rolling to our keeper with none of ours in its way gives the keeper.
   */
  private switchToLooseBall(): void {
    const s = this.state
    const b = s.ball
    const team = s.humanTeam
    if (s.control.defensiveSwitch === 'manual' || s.controlledId === null || team === null) return
    if (s.phase !== 'play' || s.drill || s.autoSwitchHold > 0 || s.autoSwitchCooldown > 0) return
    if (!this.looseForSwitch()) return
    const ours = s.players.filter((p) => p.team === team && !p.offCourt && !p.sentOff)
    const current = this.player(s.controlledId)
    // The outfield man of ours who gets to it first; nobody before it stops: the nearest to it. (Never
    // the keeper: the computer keeps him on a loose ball, the user 2026-12-16, `keeperControlAllowed`.)
    const far = ours.every((p) => p.role === 'GK' || meetBall(s, p).time === Infinity)
    const when = (p: PlayerState) => (far ? dist(p.pos, b.pos) / 6 : meetBall(s, p).time)
    let best: PlayerState | null = null
    let bestT = Infinity
    for (const p of ours) {
      if (p.role === 'GK') continue
      const t = when(p)
      if (t < bestT || (t === bestT && best !== null && p.id < best.id)) {
        bestT = t
        best = p
      }
    }
    if (!best || best.id === current.id) return
    // Their pass: only one of ours can get to before the man it was meant for.
    const meant = b.intendedReceiverId !== null ? this.player(b.intendedReceiverId) : null
    if (meant && meant.team !== team && meetBall(s, meant).time <= bestT) return
    // (Our keeper is left with the player while he may have him, sweeping a ball in behind.)
    if (current.role === 'GK' && this.keeperControlAllowed(current)) return
    const now = current.role === 'GK' ? Infinity : when(current)
    const close = current.role !== 'GK' && dist(current.pos, b.pos) < SWITCHING.looseNear
    if (now - bestT <= (close ? SWITCHING.looseNearMargin : SWITCHING.looseMargin)) return
    this.setControlled(best.id)
    s.autoSwitchCooldown = SWITCHING.autoCooldown
  }

  /** A ball nobody has and nobody was passed (`switchToLooseBall`; the defending switch leaves it). */
  private looseForSwitch(): boolean {
    const s = this.state
    const b = s.ball
    if (b.ownerId !== null || b.inHands || b.isShot || (b.z > 1 && b.landing === null)) return false
    // (A goal clearance until it is thrown.)
    if (s.clearance && !s.clearance.released) return false
    // (Our own pass on its way is the receiver's: that has its own switching. Theirs is raced for.)
    if (b.intendedReceiverId === null || b.lastKickerId === null) return true
    return this.player(b.intendedReceiverId).team !== s.humanTeam
  }

  /**
   * The player controls our keeper only (the user, 2026-12-16): when our pass to him is about to arrive
   * (`keeperHandover`), at his restart (goal clearance and the like) and while he has the ball. Shots,
   * rebounds, deflections and loose balls are the computer keeper's, to save or claim.
   */
  private keeperControlAllowed(k: PlayerState): boolean {
    const s = this.state
    if (s.ball.ownerId === k.id) return true
    if (s.restart?.takerId === k.id) return true
    if (s.clearance && s.clearance.team === k.team && !s.clearance.released) return true
    // Out of his area to sweep up their ball in behind (the user, 2026-12-16): the player takes him.
    if (keeperSweeping(s, k)) return true
    // (Already the player's on such a ball: his while he is still first to it, no flicker back.)
    const b = s.ball
    if (
      s.controlledId === k.id &&
      b.ownerId === null &&
      !b.isShot &&
      b.lastTouchTeam !== k.team &&
      s.players.every((o) => o.team === k.team || o.offCourt || meetBall(s, o).time > meetBall(s, k).time)
    )
      return true
    return this.keeperHandover?.id === k.id
  }

  /** Our keeper in the player's hands when he may not be: control to the outfield man nearest the ball. */
  private releaseKeeper(): void {
    const s = this.state
    if (s.controlledId === null || s.humanTeam === null) return
    // Our keeper sweeping a ball in behind: given to the player (nearest and assisted switching).
    const gk = s.players.find((p) => p.team === s.humanTeam && p.role === 'GK' && !p.offCourt)
    if (
      gk &&
      gk.id !== s.controlledId &&
      s.phase === 'play' &&
      s.control.defensiveSwitch !== 'manual' &&
      keeperSweeping(s, gk)
    ) {
      this.setControlled(gk.id)
      return
    }
    const k = this.player(s.controlledId)
    if (k.role !== 'GK' || this.keeperControlAllowed(k)) return
    // (Just played by him: his pass gives its receiver; a moment for that first.)
    if (s.ball.lastKickerId === k.id && s.time - s.ball.kickTime < 0.1) return
    let best: PlayerState | null = null
    let bestT = Infinity
    for (const p of s.players) {
      if (p.team !== s.humanTeam || p.role === 'GK' || p.offCourt || p.sentOff) continue
      const t = Math.min(meetBall(s, p).time, 30 + dist(p.pos, s.ball.pos))
      if (t < bestT) {
        bestT = t
        best = p
      }
    }
    if (best) this.setControlled(best.id)
  }

  /** Our keeper is given to the player once the pass to him is about to arrive (`KEEPER_HANDOVER`). */
  private updateKeeperHandover(): void {
    const s = this.state
    const h = this.keeperHandover
    if (!h) return
    const b = s.ball
    if (s.phase !== 'play' || b.ownerId !== null || b.intendedReceiverId !== h.id) {
      this.keeperHandover = null
      return
    }
    const k = this.player(h.id)
    const speed = len(b.vel)
    const eta = speed > 0.3 ? dist(b.pos, k.pos) / speed : Infinity
    // (Kept until the ball is his or goes elsewhere: it is what lets the player have him meanwhile.)
    if (s.time - h.since >= KEEPER_HANDOVER.after && eta <= KEEPER_HANDOVER.before) this.setControlled(h.id)
    // Given him with the stick let go or still held from the pass: he steps onto the ball's way to take
    // it, as the computer would (the user's video, 2026-12-16: standing still, it ran past him in).
    if (s.controlledId === h.id && (this.staleStick || !this.humanDir)) {
      const { point, time } = meetBall(s, k)
      if (time === Infinity) return
      const to = sub(point, k.pos)
      const d = len(to)
      const n = d > 1e-6 ? { x: to.x / d, y: to.y / d } : { x: 0, y: 0 }
      const m = d > 0.1 ? Math.min(1, d / 0.4) : 0
      k.moveIntent = { x: n.x * m, y: n.y * m }
      k.sprint = d > 1.5
    }
  }

  /** The human through on goal with the sprint held keeps its pace to the end of the move (`BREAKAWAY`). */
  private updateBreakaway(): void {
    const s = this.state
    for (const p of s.players) {
      if (!p.sprintKept) continue
      const b = s.ball
      const his = b.ownerId === p.id || (b.ownerId === null && b.lastTouchId === p.id && !b.isShot)
      if (p.id !== s.controlledId || !p.sprint || s.phase !== 'play' || !his) p.sprintKept = false
    }
    if (s.controlledId === null || s.phase !== 'play' || s.drill) return
    const h = this.player(s.controlledId)
    if (h.sprintKept || !h.sprint || s.ball.ownerId !== h.id || h.team !== s.humanTeam) return
    const dir = s.teams[h.team].attackDir
    if (dir * h.pos.y <= 0) return
    const goal = { x: 0, y: dir * COURT.halfLength }
    const mine = dist(h.pos, goal)
    const covered = s.players.some(
      (o) =>
        o.team !== h.team && o.role !== 'GK' && !o.offCourt && dist(o.pos, goal) < mine - BREAKAWAY.goalSide,
    )
    if (!covered) h.sprintKept = true
  }

  /** After losing the ball, hand control to a defender who can actually influence play. */
  private autoSwitchDefender(): void {
    const s = this.state
    if (s.humanTeam === null || s.ball.ownerId === null) return
    const carrier = this.player(s.ball.ownerId)
    const ranked = s.players
      .filter((p) => p.team === s.humanTeam && p.role !== 'GK')
      .map((p) => ({ p, t: estimateTimeToReach(p, carrier.pos) }))
      .sort((a, b) => a.t - b.t || a.p.id - b.p.id)
    if (ranked.length === 0) return
    const current = ranked.find((r) => r.p.id === s.controlledId)
    if (!current || current.t > ranked[0]!.t + 0.5) this.setControlled(ranked[0]!.p.id)
  }

  /** AI layer events (rotations); same stream as the simulation's own. */
  emitEvent(e: MatchEvent): void {
    this.emit(e)
  }

  private emit(e: MatchEvent): void {
    this.events.push(e)
    this.recordStats(e)
  }

  /** The statistics of the person now in court slot `id` (created on first use). */
  private personStats(id: number): PlayerMatchStats {
    const p = this.player(id)
    return this.personStatsFor(p.profile.id, p.team)
  }

  private personStatsFor(profileId: number, team: TeamId): PlayerMatchStats {
    const all = this.state.playerStats
    return (all[profileId] ??= {
      team,
      goals: 0,
      assists: 0,
      shots: 0,
      shotsOnTarget: 0,
      passes: 0,
      passesCompleted: 0,
      plusMinus: 0,
      seconds: 0,
      saves: 0,
      fouls: 0,
      tacklesWon: 0,
    })
  }

  /** Playing time: every second the match clock runs counts for the players on the court. */
  private updatePlayingTime(): void {
    const s = this.state
    const d = this.lastClock !== null ? this.lastClock - s.clock : 0
    this.lastClock = s.clock
    // (A new half resets the clock: a jump, not playing time.)
    if (s.drill || d <= 0 || d > 0.5) return
    // (A man walking off to be replaced still holds the slot until the substitute comes on.)
    for (const p of s.players)
      if ((!p.offCourt || p.leaving !== null) && !p.sentOff) this.personStats(p.id).seconds += d
  }

  /** Team and player statistics are derived from the authoritative event stream. */
  private recordStats(e: MatchEvent): void {
    const st = this.state.stats
    const teamOf = (id: number) => this.player(id).team
    switch (e.type) {
      case 'BallKicked':
        // A new kick: whatever shot was in flight is over (ShotTaken follows a shot's own kick).
        this.shotInFlight = null
        break
      case 'ShotTaken':
        st[e.team].shots++
        this.shotInFlight = e.team
        this.personStats(e.playerId).shots++
        this.shotBy = this.player(e.playerId).profile.id
        break
      case 'Save': {
        const keeperTeam = teamOf(e.playerId)
        // A save (and a shot on target) only if it was a shot: a keeper also stops passes and chips.
        const shooter: TeamId = keeperTeam === 0 ? 1 : 0
        if (this.shotInFlight === shooter) {
          st[keeperTeam].saves++
          st[shooter].shotsOnTarget++
          this.personStats(e.playerId).saves++
          if (this.shotBy !== null) this.personStatsFor(this.shotBy, shooter).shotsOnTarget++
        }
        this.shotInFlight = null
        break
      }
      case 'GoalScored': {
        st[e.team].goals++
        if (this.shotInFlight === e.team) {
          st[e.team].shotsOnTarget++
          if (this.shotBy !== null) this.personStatsFor(this.shotBy, e.team).shotsOnTarget++
        }
        this.shotInFlight = null
        const g = this.state.goals[this.state.goals.length - 1]
        if (g && g.team === e.team && !g.ownGoal) {
          if (g.scorerProfileId != null) this.personStatsFor(g.scorerProfileId, e.team).goals++
          if (g.assistProfileId != null) this.personStatsFor(g.assistProfileId, e.team).assists++
        }
        for (const p of this.state.players)
          if ((!p.offCourt || p.leaving !== null) && !p.sentOff)
            this.personStats(p.id).plusMinus += p.team === e.team ? 1 : -1
        break
      }
      case 'PassStarted':
        st[teamOf(e.playerId)].passes++
        this.personStats(e.playerId).passes++
        break
      case 'PassCompleted':
        st[teamOf(e.playerId)].passesCompleted++
        this.personStats(e.playerId).passesCompleted++
        break
      case 'Tackle':
        if (e.success) this.personStats(e.playerId).tacklesWon++
        break
      case 'BallOut':
        if (e.restart === 'corner') st[e.team].corners++
        if (e.restart === 'kickIn') st[e.team].kickIns++
        break
      case 'Foul':
        if (e.card === 'yellow') st[e.team].yellowCards++
        if (e.card === 'red') st[e.team].redCards++
        st[e.team].fouls++
        this.personStats(e.offenderId).fouls++
        break
      default:
        break
    }
  }
}

// ------------------------------------------------------------------ setup

export function createInitialState(setup: MatchSetup): MatchState {
  const rng = new SeededRandom(deriveSeed(setup.seed, 'squads'))
  const defs = [setup.home, setup.away] as const
  const players: PlayerState[] = []
  for (let t = 0; t < 2; t++) {
    const def = defs[t]!
    for (let i = 0; i < STARTING_ROLES.length; i++) {
      const role = STARTING_ROLES[i]!
      const id = players.length
      const profile = generatePlayer(rng, id, role, STARTING_NUMBERS[i]!, def.quality, {
        ...(def.category !== 'club' ? { nation: def.nation } : {}),
        women: def.category === 'women',
      })
      // Real squads only from a local, git-ignored roster file (private local play).
      const roster = localRoster(def.id)
      const real = roster ? pickStartingFive(roster)[i] : null
      if (real) applyRosterPlayer(profile, real)
      applySquadPlayer(profile, setup.squads?.[t]?.[i])
      if (setup.humanTeam !== null && t !== setup.humanTeam) {
        // Difficulty: the computer opponent's attributes are shifted (decision and execution quality).
        const off = DIFFICULTY[setup.difficulty ?? 'normal'].attributeOffset
        const attrs = { ...profile.attributes }
        for (const k of Object.keys(attrs) as (keyof typeof attrs)[]) attrs[k] = clamp(attrs[k] + off, 1, 100)
        profile.attributes = attrs
      }
      players.push({
        id,
        team: t as TeamId,
        role,
        profile,
        pos: { x: 0, y: 0 },
        vel: { x: 0, y: 0 },
        facing: t === 0 ? Math.PI / 2 : -Math.PI / 2,
        moveIntent: { x: 0, y: 0 },
        faceTarget: null,
        sprint: false,
        sole: false,
        stamina: 1,
        shift: 1,
        touchCooldown: 0,
        tackleCooldown: 0,
        tackleStreak: 0,
        tackleStreakTimer: 0,
        tackleStreakOn: null,
        action: 'none',
        actionTime: 0,
        buffered: null,
        aiTarget: { x: 0, y: 0 },
        aiDecisionTimer: (id % 6) / 60,
        aiHoldTimer: 0,
        aiBreakawayCorner: 0,
        aiChallengeTimer: 0,
        aiChallengeSide: 0,
        dribbleTouchTimer: 0,
        saveDive: false,
        saveSide: 1,
        shotStartX: null,
        shotStartOut: null,
        aiSetPieceTimer: 0,
        aiRunTimer: 0,
        aiRunCooldown: 0,
        aiMarkId: null,
        yellowCards: 0,
        sentOff: false,
        offCourt: false,
        leaving: null,
        aiRunTarget: { x: 0, y: 0 },
        aiRecoverTimer: 0,
        aiMove: null,
        aiMoveReadyAt: 0,
        aiDecision: '',
        aiState: '',
      })
    }
  }
  const team = (i: 0 | 1) => {
    const d = defs[i]
    return {
      id: i,
      name: d.name,
      shortName: d.shortName,
      primaryColor: d.primaryColor,
      secondaryColor: d.secondaryColor,
      numberColor: d.numberColor,
      attackDir: i === 0 ? (1 as const) : (-1 as const),
      tactics: mergeTactics(mergeTactics(DEFAULT_TACTICS, d.tactics ?? {}), setup.tactics?.[i] ?? {}),
    }
  }
  return {
    tick: 0,
    time: 0,
    playingTime: 0,
    half: 1,
    clock: { ...DEFAULT_RULES, ...setup.rules }.halfLength,
    rules: { ...DEFAULT_RULES, ...setup.rules },
    firstKickoffTeam: 0,
    stats: [emptyStats(), emptyStats()],
    playerStats: {},
    phase: 'restart',
    phaseTimer: 0,
    restart: null,
    teams: [team(0), team(1)],
    score: [0, 0],
    goals: [],
    celebration: null,
    lastPass: null,
    lastShot: null,
    players,
    ball: {
      pos: { x: 0, y: 0 },
      z: 0,
      vel: { x: 0, y: 0 },
      vz: 0,
      spin: 0,
      mode: 'dead',
      ownerId: null,
      lastTouchId: null,
      lastTouchTeam: null,
      intendedReceiverId: null,
      duel: null,
      contest: null,
      isShot: false,
      blockedTouchId: null,
      landing: null,
      kickPos: { x: 0, y: 0 },
      kickTime: 0,
      inHands: false,
      handsTimer: 0,
      keeperRetouchId: null,
      thrownBy: null,
      shotScreen: 0,
      shotLongRange: false,
      shotPlaced: false,
      lastKickerId: null,
    },
    humanTeam: setup.humanTeam,
    controlledId:
      setup.humanTeam === null
        ? null
        : players.find((p) => p.team === setup.humanTeam && p.role === 'PIVOT')!.id,
    switchCooldown: 0,
    autoSwitchCooldown: 0,
    autoSwitchHold: 0,
    control: { ...DEFAULT_CONTROL_OPTIONS, ...setup.control },
    difficulty: setup.difficulty ?? 'normal',
    indirectKickBy: null,
    accumulatedFouls: [0, 0],
    coach: [0, 1].map((team) =>
      setup.coachTeam?.team === team
        ? { ...newCoach(), subsOnly: true, off: !setup.coachTeam.autoSubs }
        : newCoach(),
    ) as [CoachState, CoachState],
    carrierStill: { id: null, t: 0 },
    humanCarry: {
      id: null,
      sole: 0,
      sprint: 0,
      turns: 0,
      facing: 0,
      turning: false,
      ref: 0,
      sprinting: false,
      sprintFor: 0,
    },
    shortHanded: [],
    bench: [createBench(setup, 0), createBench(setup, 1)],
    substitutions: [],
    dismissed: [],
    clearance: null,
    defTransition: [false, false],
    pressTrigger: [null, null],
    rotation: [null, null],
    rotationReadyAt: [0, 0],
    rotationStats: [emptyRotationStats(), emptyRotationStats()],
    rotationTeam: [emptyRotationTeam(), emptyRotationTeam()],
    drill: false,
    calledRun: null,
    labOpening: null,
    labSpots: null,
    possessionSinceTick: 0,
    teamPhase: ['setPiece', 'setPiece'],
    aiPrevPossession: null,
    possessionTeam: null,
    rngState: 0,
  }
}

// ------------------------------------------------------------------ shot context

/** Shot from `SCREEN.longRange` (8 m) or more, or from a tight angle (the goal mouth looks narrow from the shooter). */
export function isLongRangeShot(pos: Vec2, attackDir: 1 | -1): boolean {
  const goalY = attackDir * COURT.halfLength
  if (Math.hypot(pos.x, goalY - pos.y) >= SCREEN.longRange) return true
  const a1 = Math.atan2(goalY - pos.y, POST_X - pos.x)
  const a2 = Math.atan2(goalY - pos.y, -POST_X - pos.x)
  let angle = Math.abs(a1 - a2)
  if (angle > Math.PI) angle = 2 * Math.PI - angle
  return angle < SCREEN.tightAngle
}

/**
 * How much the keeper's view of the shooter is blocked (0..1): players (either team) standing close to
 * the line between the ball and the keeper, weighted more when they are near the keeper.
 */
export function screenFactor(state: MatchState, shooter: PlayerState, keeper: PlayerState): number {
  const ax = shooter.pos.x
  const ay = shooter.pos.y
  const vx = keeper.pos.x - ax
  const vy = keeper.pos.y - ay
  const l2 = vx * vx + vy * vy
  if (l2 < 1e-6) return 0
  let best = 0
  for (const q of state.players) {
    if (q.id === shooter.id || q.id === keeper.id) continue
    const t = ((q.pos.x - ax) * vx + (q.pos.y - ay) * vy) / l2
    if (t < 0.12 || t > 0.97) continue
    const px = ax + vx * t
    const py = ay + vy * t
    const perp = Math.hypot(q.pos.x - px, q.pos.y - py)
    if (perp >= SCREEN.lineWidth) continue
    const toKeeper = Math.hypot(keeper.pos.x - q.pos.x, keeper.pos.y - q.pos.y)
    const near = toKeeper < 3 ? 1 : toKeeper < 9 ? 1 - ((toKeeper - 3) / 6) * 0.6 : 0.4
    best = Math.max(best, (1 - perp / SCREEN.lineWidth) * near)
  }
  return clamp(best, 0, 1)
}

/**
 * A team's substitutes (7.5): a spare keeper and outfield players, from their own random stream so
 * the starting fives (and every match) are the same as before benches existed. A local roster fills
 * the bench with its players after the starting five, by position (the spare keeper slot only with a
 * keeper; before: in list order, so a roster's third keeper came on as an outfield player).
 */
function createBench(setup: MatchSetup, t: TeamId): BenchPlayer[] {
  const def = t === 0 ? setup.home : setup.away
  const rng = new SeededRandom(deriveSeed(setup.seed, `bench${t}`))
  const roster = localRoster(def.id)
  const five = roster ? pickStartingFive(roster) : []
  const rest = roster
    ? pickBench(
        roster.filter((r) => !five.includes(r)),
        BENCH_ROLES,
      )
    : []
  const out: BenchPlayer[] = []
  for (let i = 0; i < BENCH_ROLES.length; i++) {
    const role = BENCH_ROLES[i]!
    const profile = generatePlayer(
      rng,
      10 + t * BENCH_ROLES.length + i,
      role,
      BENCH_NUMBERS[i]!,
      def.quality,
      {
        ...(def.category !== 'club' ? { nation: def.nation } : {}),
        women: def.category === 'women',
      },
    )
    const real = rest[i]
    if (real) applyRosterPlayer(profile, real)
    applySquadPlayer(profile, setup.squads?.[t]?.[STARTING_ROLES.length + i])
    if (setup.humanTeam !== null && t !== setup.humanTeam) {
      const off = DIFFICULTY[setup.difficulty ?? 'normal'].attributeOffset
      const attrs = { ...profile.attributes }
      for (const k of Object.keys(attrs) as (keyof typeof attrs)[]) attrs[k] = clamp(attrs[k] + off, 1, 100)
      profile.attributes = attrs
    }
    out.push({ profile, yellowCards: 0, stamina: 1, shift: 1 })
  }
  return out
}
