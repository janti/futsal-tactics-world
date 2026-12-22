import type { SetPieceRoutineId, TeamTactics } from './Tactics'
import type { Difficulty } from './Difficulty'
import type { Vec2 } from '../core/math/vec2'
import type { ControlOptions } from './ControlOptions'
import type { MatchRules, TeamStats } from './MatchRules'
import type { Rotation, RotationStats } from '../ai/team/rotations'
import type { MovementKind } from '../ai/team/rotationLibrary'
import type { IndividualMove, RotationTeamState } from '../ai/team/rotationState'
import type { CoachState } from '../ai/team/coach'

export type TeamId = 0 | 1
export type AttackDir = 1 | -1

export type PlayerRole = 'GK' | 'FIXO' | 'ALA_L' | 'ALA_R' | 'PIVOT'

/** All attributes on a 1–100 scale. */
export interface PlayerAttributes {
  // technical
  passing: number
  firstTouch: number
  ballControl: number
  dribbling: number
  soleControl: number
  finishing: number
  shotPower: number
  shotAccuracy: number
  weakFoot: number
  tackling: number
  interception: number
  pivotPlay: number
  // physical
  acceleration: number
  sprintSpeed: number
  agility: number
  balance: number
  strength: number
  stamina: number
  reactionSpeed: number
  recovery: number
  // mental
  decisions: number
  anticipation: number
  vision: number
  composure: number
  positioning: number
  teamwork: number
  workRate: number
  creativity: number
  tacticalIntelligence: number
  concentration: number
  // goalkeeping
  reflexes: number
  handling: number
  gkPositioning: number
  oneOnOne: number
  diving: number
  throwing: number
  distribution: number
  footwork: number
}

export interface PlayerProfile {
  id: number
  firstName: string
  lastName: string
  nationality: string
  age: number
  heightCm: number
  weightKg: number
  preferredFoot: 'left' | 'right'
  shirtNumber: number
  position: PlayerRole
  attributes: PlayerAttributes
  /** Appearance (visual only). */
  skinTone: number
  hairColor: number
  hairStyle: number
}

export type PlayerActionKind =
  | 'none'
  | 'pass'
  | 'shot'
  | 'throw'
  | 'tackle'
  | 'save'
  | 'receive'
  /** Fouled hard: goes down and gets up again (`FALL`). */
  | 'fall'
  /** Fouled: knocked off balance for a moment. */
  | 'stumble'

export interface PlayerState {
  id: number
  team: TeamId
  role: PlayerRole
  profile: PlayerProfile
  pos: Vec2
  vel: Vec2
  /** Facing angle in sim space (atan2 of the facing vector). */
  facing: number
  /** Desired movement, magnitude 0..1. Written by input or AI, consumed by movement physics. */
  moveIntent: Vec2
  /** Optional explicit facing target (e.g. face the ball while shuffling). */
  faceTarget: Vec2 | null
  sprint: boolean
  sole: boolean
  /** How far the sprint / sole trigger is pressed, 0..1 (X1.4); unset is 1 (keyboard, the AI). */
  sprintAmount?: number
  /** The human through on goal with the sprint held: its pace kept to the end (`BREAKAWAY`). */
  sprintKept?: boolean
  soleAmount?: number
  /** Goalkeeper's current save is a dive (far corner) rather than a standing parry. */
  saveDive: boolean
  /** Goalkeeper: side of the current save in his own frame (+1 = his left, -1 = his right), fixed at the save. */
  saveSide: number
  /** Goalkeeper: where he stood across the goal when the current shot was struck (null: no shot). */
  shotStartX: number | null
  /** Goalkeeper: how far off his line he stood when the current shot was struck (null: no shot). */
  shotStartOut: number | null
  /** Overall stamina for the match, 1..`STAMINA.min` (slow; 7.6). */
  stamina: number
  /** Shift stamina, 1..`SHIFT.min`: drains in 3-4 official minutes of play, back on the bench. */
  shift: number
  /** Seconds before this player can touch the ball again. */
  touchCooldown: number
  tackleCooldown: number
  /**
   * Tackles in a row on the same carrier (`FOUL.repeatWindow` apart at most) and the time left before
   * the run is over: hacking at a man again and again is a foul sooner or later.
   */
  tackleStreak: number
  tackleStreakTimer: number
  tackleStreakOn: number | null
  /** Current visible action, for animation and rules. */
  action: PlayerActionKind
  actionTime: number
  /** Buffered human action (executed when the player gains control within the buffer window). */
  buffered: BufferedAction | null
  /** AI bookkeeping. */
  aiTarget: Vec2
  aiDecisionTimer: number
  aiHoldTimer: number
  /** Corner chosen for the current breakaway finish (-1 / 1 sim x side, 0 = none). */
  aiBreakawayCorner: number
  /** 1v1 dribble challenge in progress: time left and the side (sim x sign) he goes past on. */
  aiChallengeTimer: number
  aiChallengeSide: number
  /** Time until the next sprint-dribble touch is possible. */
  dribbleTouchTimer: number
  /** Set-piece shooter: time left to strike the routine pass first time. */
  aiSetPieceTimer: number
  /** Run in behind / back-post run in progress: time left, cooldown before the next one, target. */
  aiRunTimer: number
  aiRunCooldown: number
  /** AI defending: the opponent this player is marking (kept unless a clearly better pairing appears). */
  aiMarkId: number | null
  /** Cautions this match (Law 12); a second one is a sending-off. */
  yellowCards: number
  /**
   * Sent off and not yet replaced: parked off the court by the bench, out of play for everybody
   * (physics, AI, rules). His team plays a man short (`MatchState.shortHanded`).
   */
  sentOff: boolean
  /**
   * Out of play for everybody (physics, AI, rules): sent off, or walking off to the substitution
   * zone for a substitute (`leaving`).
   */
  offCourt: boolean
  /** Walking off for this substitute (profile id from the bench), null when not being replaced. */
  leaving: number | null
  aiRunTarget: Vec2
  /** Just lost the ball: time left of the immediate sprint back into the defensive shape. */
  aiRecoverTimer: number
  /** AI: the carrier's last decision (utility option kind), for debugging. */
  aiDecision: string
  aiState: string
  /** Wrong-footed by a feint until this match time (s), see `CLOSE_DOWN` in movement.ts. */
  aiFooledUntil?: number
  /** Individual movement in progress (V-cut, between the lines), or null. */
  aiMove: IndividualMove | null
  /** Earliest simulation time for his next individual movement. */
  aiMoveReadyAt: number
}

export type BufferedAction =
  | { kind: 'pass'; through: boolean; dir: Vec2; ttl: number; power?: number; chip?: boolean; run?: boolean }
  | { kind: 'shot'; power: number; dir: Vec2; ttl: number }

export type BallMode = 'free' | 'controlled' | 'dead'

export interface BallState {
  pos: Vec2
  z: number
  vel: Vec2
  vz: number
  /** Side spin approximation (rad/s, positive curves left of travel direction). */
  spin: number
  mode: BallMode
  ownerId: number | null
  lastTouchId: number | null
  lastTouchTeam: TeamId | null
  /** Player id the current pass is intended for. */
  intendedReceiverId: number | null
  /** True while the last kick was a shot (used by goalkeeper and statistics). */
  isShot: boolean
  /** Where the ball was last kicked from (flight distance gives the keeper reaction time). */
  kickPos: Vec2
  /** Simulation time of the last kick. */
  kickTime: number
  /**
   * The goalkeeper holds the ball in their hands (after a save, or gathering an opponent's ball in
   * their own penalty area). Opponents cannot challenge it. A back pass from a teammate is played
   * with the feet instead, like an outfield player.
   */
  inHands: boolean
  /** Seconds the keeper has had the ball (hands or feet) in the own half: four-second rule. */
  handsTimer: number
  /**
   * Keeper who released the ball in the own half and may not touch it again there until an opponent
   * has touched it (futsal second-possession rule), or null.
   */
  keeperRetouchId: number | null
  /**
   * The keeper who threw (or released from the hands) the ball, until anybody else touches it: a goal
   * cannot be scored straight from a keeper's throw at either end. Null otherwise.
   */
  thrownBy: number | null
  /**
   * For the current shot: how much the keeper's view was screened at the moment of the shot
   * (0 = clear view, 1 = fully screened), and whether it was a long-range or tight-angle shot.
   */
  shotScreen: number
  shotLongRange: boolean
  /** The current shot is a quick low placed shot (a tap): the keeper cannot hold it. */
  shotPlaced: boolean
  /**
   * The human player's pass to a marked man with his marker in the way (1-2 m apart): who gets to it
   * first was decided when it was played. Null for every other ball.
   */
  duel: { receiverId: number; defenderId: number; receiverWins: boolean } | null
  /** A loose ball two opponents reached together: who lost the contest for it, until when. */
  contest: { loserId: number; until: number } | null
  /**
   * Player whose deliberate kick (pass, shot, kick-in...) last played the ball, or null after a
   * deflection, save or block. A keeper may not handle a ball deliberately kicked to him by a teammate.
   */
  lastKickerId: number | null
  /**
   * Set-piece taker who may not touch the ball again until another player has touched it
   * (no double touch after a kick-in, corner or kick-off).
   */
  blockedTouchId: number | null
  /** Where the current lofted ball (chip, lobbed throw) comes down, for the receiver; else null. */
  landing: Vec2 | null
}

export type RestartType = 'kickoff' | 'kickIn' | 'corner' | 'goalClearance' | 'freeKick'

export interface RestartInfo {
  type: RestartType
  team: TeamId
  spot: Vec2
  takerId: number
  timer: number
  /**
   * The taker is at the ball and play restarts only when the ball is kicked: kick-ins, corners and
   * kick-offs cannot be dribbled.
   */
  ready: boolean
  /** Seconds since the restart became ready (four-second rule for kick-ins and corners). */
  readyTimer: number
  /**
   * Direction the taker is aiming the restart (unit vector). The taker stands behind the ball along
   * this direction, so turning the aim walks him around the ball while the ball stays on the line.
   */
  aimDir: Vec2
  /**
   * False while the ball that went out is still flying/rolling off the court (to the boards and
   * back); it is then placed on the restart spot.
   */
  ballPlaced: boolean
  /** AI set-piece routine: player ids for its roles (fixed once). */
  routineIds?: number[]
  /** The set-piece routine played (picked once; the Lab sets it). */
  routine?: SetPieceRoutineId
  /** A shot asked for at a penalty / DFKSAF / direct free kick: the taker's run-up to it (`RUN_UP`). */
  runUp?: { dir: Vec2; power: number; t: number; fire?: boolean }
  /** Free kick: direct (after a foul; a goal may be scored from it), else indirect. */
  direct?: boolean
  /**
   * Direct free kick taken as a penalty (from the penalty mark) or a DFKSAF (no wall): only the taker
   * and the defending keeper near the ball, no four-second limit.
   */
  kick?: PenaltyKind
  /** AI: the side of the goal the taker of a penalty or DFKSAF aims at (fixed once). */
  shotSide?: 1 | -1
  /**
   * Free kick to a tired team: the taker holds back this long (s) before going to the ball, so tired
   * players can be changed (the four seconds start only once somebody is at the ball).
   */
  wait?: number
}

export type PenaltyKind = 'penalty' | 'dfksaf'
/** A caution (yellow) or a sending-off (red). */ export type CardKind = 'yellow' | 'red'

export type TeamPhase = 'attack' | 'transitionAttack' | 'defence' | 'transitionDefence' | 'setPiece' | 'dead'

export type MatchPhase = 'restart' | 'play' | 'goal' | 'halftime' | 'fulltime'

export interface TeamState {
  id: TeamId
  name: string
  shortName: string
  primaryColor: number
  secondaryColor: number
  numberColor: number
  attackDir: AttackDir
  /** Formation and pressing (Milestone 6); changed with the SetTactics command. */
  tactics: TeamTactics
}

export type PressTriggerKind = 'backPass' | 'backToGoal' | 'poorTouch' | 'touchline' | 'substitution'

export interface PressTrigger {
  kind: PressTriggerKind
  /** Simulation time when the jump ends. */
  until: number
  /** The opponent the press goes to (the receiver of a back pass, the carrier), if any. */
  targetId: number | null
}

/** One goal for the half-time and full-time screens. */
/** One person's match statistics (the court slot may hold somebody else after a substitution). */
export interface PlayerMatchStats {
  team: TeamId
  goals: number
  assists: number
  shots: number
  shotsOnTarget: number
  passes: number
  passesCompleted: number
  /** Goals for minus goals against while he was on the court. */
  plusMinus: number
  /** Playing time on the court (match clock seconds). */
  seconds: number
  saves: number
  fouls: number
  tacklesWon: number
}

export interface GoalRecord {
  team: TeamId
  /** Scorer, or for an own goal the defender who put it in (a court slot: the person is below). */
  scorerId: number | null
  assistId: number | null
  /** The persons (profile ids): a slot may hold somebody else after a substitution. */
  scorerProfileId?: number | null
  assistProfileId?: number | null
  ownGoal: boolean
  /** Playing time (s) since the start of the match. */
  at: number
}

/** Players of a team on the court (the keeper included; sent-off players not). */
export function onCourt(s: MatchState, team: TeamId): number {
  let n = 0
  for (const p of s.players) if (p.team === team && !p.sentOff) n++
  return n
}

/** A substitute on the bench (7.5): the person and what he carries on and off the court. */
export interface BenchPlayer {
  profile: PlayerProfile
  yellowCards: number
  stamina: number
  shift: number
}

/** A substitution ordered for a team: `outId` (court slot) leaves, the bench player `inProfileId` comes on. */
export interface SubstitutionOrder {
  team: TeamId
  outId: number
  inProfileId: number
}

/** A player by profile id: on the court, on the bench or sent off. */
export function profileById(s: MatchState, id: number): PlayerProfile | null {
  for (const p of s.players) if (p.profile.id === id) return p.profile
  for (const b of s.bench) for (const e of b) if (e.profile.id === id) return e.profile
  return s.dismissed.find((p) => p.id === id) ?? null
}

export interface ShortHanded {
  team: TeamId
  playerId: number
  /** Seconds of playing time left (counted only while the ball is in play). */
  remaining: number
}

export interface MatchState {
  tick: number
  /** Simulation time in seconds since kick-off of the session. */
  time: number
  /** Effective playing time (clock stops when the ball is dead). */
  playingTime: number
  /** Current half (1 or 2). */
  half: 1 | 2
  /** Match clock: seconds remaining in the current half. */
  clock: number
  rules: MatchRules
  /** Team that kicked off the first half (the other team kicks off the second). */
  firstKickoffTeam: TeamId
  stats: [TeamStats, TeamStats]
  /** Statistics per person (profile id), from the event stream and the clock. */
  playerStats: Record<number, PlayerMatchStats>
  phase: MatchPhase
  phaseTimer: number
  restart: RestartInfo | null
  teams: [TeamState, TeamState]
  score: [number, number]
  goals: GoalRecord[]
  /** The team celebrating its goal: where it gathers and since when everybody is there. */
  celebration: { team: TeamId; spot: Vec2; since: number | null } | null
  /** The last completed pass of the team on the ball (assists). */
  lastPass: { from: number; to: number } | null
  /** The last shot (a goal off the keeper or a defender is the shooter's). */
  lastShot: { playerId: number; team: TeamId; time: number } | null
  players: PlayerState[]
  ball: BallState
  /** Human-controlled team, or null for AI vs AI. */
  humanTeam: TeamId | null
  controlledId: number | null
  /** Blocks the next switch button press briefly (the button's own repeat guard). */
  switchCooldown: number
  /** Between two automatic switches (it does not block the switch button). */
  autoSwitchCooldown: number
  /** After a manual switch, automatic defensive switching pauses for this long (seconds). */
  autoSwitchHold: number
  control: ControlOptions
  /**
   * Taker of an indirect free kick until another player touches the ball: a goal scored straight
   * from it does not count (goal clearance instead).
   */
  indirectKickBy: number | null
  /** Direct-free-kick fouls each team has committed in this half (accumulated fouls, Law 12). */
  accumulatedFouls: [number, number]
  /** The ball carrier standing (nearly) still with the ball: who, and for how many seconds. */
  carrierStill: { id: number | null; t: number }
  /**
   * The human carrier surfing, for the press on him (`HUMAN_PRESS`): seconds on the sole with the ball,
   * and seconds sprinting across with it (ebbing away at half speed while he does something else);
   * `turns`: the sharp turns he has made with it holding the sprint, ebbing away (`SPRINT_TURN`), from
   * his `facing` last tick; `turning`: turning sharply this tick.
   */
  humanCarry: {
    id: number | null
    sole: number
    sprint: number
    turns: number
    facing: number
    turning: boolean
    /** Where he was heading with the sprint held (rad, lagging his facing; `SPRINT_TURN.breakAngle`). */
    ref: number
    /** The sprint held last tick. */
    sprinting: boolean
    /** For how long (s) the sprint has been held with the ball. */
    sprintFor: number
  }
  /** The computer coach of each team (7.9, `src/ai/team/coach.ts`; unused for the human team). */
  coach: [CoachState, CoachState]
  /**
   * Players sent off and not yet replaced, oldest first, each with the playing time left before his
   * team may complete itself again (Law 3: 2 minutes, or at once when the opponents score while
   * they have more players on the court).
   */
  shortHanded: ShortHanded[]
  /** Substitutes of each team (7.5). The court slots (`players`) stay; a substitution swaps persons. */
  bench: [BenchPlayer[], BenchPlayer[]]
  /** Substitutions ordered but not begun yet (the player is on the ball or taking a restart). */
  substitutions: SubstitutionOrder[]
  /** Players sent off and replaced: out of the match for good. */
  dismissed: PlayerProfile[]
  /**
   * Goal clearance in progress: the team taking it, whether the keeper has released the ball and the
   * spot. Until the released ball has left the penalty area nobody may touch it (otherwise it is
   * retaken) and players not under human control stay out of the area.
   */
  clearance: { team: TeamId; released: boolean; spot: Vec2 } | null
  /**
   * AI: a team caught out of shape after losing the ball (counter-attack against it): a goal-side
   * player presses, the others sprint back to their men, until the attackers play the ball back, the
   * ball goes dead or the team is back in shape.
   */
  defTransition: [boolean, boolean]
  /**
   * Pressing trigger per defending team (Milestone 6): a cue (back pass, back to goal, poor touch, ball
   * by the touch line) on which the team jumps — tight press, a second man to trap, everybody marking
   * tight — until `until` (state.time). Null when none is active.
   */
  pressTrigger: [PressTrigger | null, PressTrigger | null]
  /** Attacking rotation in progress per team (Milestone 6, stage 3; see ai/team/rotations.ts). */
  rotation: [Rotation | null, Rotation | null]
  /** Simulation time from which each team may start its next rotation. */
  rotationReadyAt: [number, number]
  /** Rotations started / completed per team and kind (analysis, tests, the debug overlay). */
  rotationStats: [Record<MovementKind, RotationStats>, Record<MovementKind, RotationStats>]
  /**
   * Tactical Lab drill defence: computer-controlled defenders move, mark and screen but do not cut out
   * passes, take the ball off the carrier or sprint — the attack's pattern can be practised. Never on
   * in a match.
   */
  drill: boolean
  /**
   * The human's "make a run" call (`CallRun`): this teammate runs in behind until `until` (match
   * seconds) while the team keeps the ball; the AI does not take him off it. Null: none.
   */
  /**
   * Tactical Lab only: the computer carrier `from` plays this pass first (the pass that starts an own
   * rotation being tried). Null in matches.
   */
  labOpening: { from: number; to: number } | null
  /** Tactical Lab only: where the defenders stand at the set piece being tried (player id -> spot). */
  labSpots: Record<number, Vec2> | null
  calledRun: {
    id: number
    until: number
    /** An own set-piece routine's taker: the moves still to run after `aiRunTarget`, run exactly. */
    legs?: Vec2[]
  } | null
  /** Rotation library bookkeeping per team: selection, reservations, observed defending, credits. */
  rotationTeam: [RotationTeamState, RotationTeamState]
  /** AI bookkeeping: possession seen on the previous AI update. */
  aiPrevPossession: TeamId | null
  /** Strength of the computer opponent (affects only the non-human team). */
  difficulty: Difficulty
  possessionTeam: TeamId | null
  /** Tick when the current possession team got the ball (for the counter-attack window). */
  possessionSinceTick: number
  /** AI team phase of each team (see ai/team/phases.ts). */
  teamPhase: [TeamPhase, TeamPhase]
  rngState: number
}
