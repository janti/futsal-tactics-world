import { GAME_RULES, OFFICIAL_RULES } from '../rules/RulesEdition'

/**
 * Static simulation configuration. Court geometry follows the standard 40 x 20 m futsal court.
 * Physics values are initial tuning values for playtesting, not final.
 */

export const TICK_RATE = 60
export const DT = 1 / TICK_RATE
/** Never simulate more than this much real time per rendered frame (prevents catch-up spirals). */
export const MAX_FRAME_TIME = 0.25

const LAW1 = GAME_RULES.court

/** Court geometry: the markings from the rules edition; 40 x 20 m is the game's choice within it. */
export const COURT = {
  length: 40,
  width: 20,
  halfLength: 20,
  halfWidth: 10,
  goalWidth: LAW1.goalWidth,
  goalHalfWidth: LAW1.goalWidth / 2,
  goalHeight: LAW1.goalHeight,
  goalDepth: 1,
  postSize: LAW1.lineWidth,
  centerCircleRadius: LAW1.centreCircleRadius,
  /** Penalty area: quarter circles of this radius centred on the outside of each post, joined by a straight line. */
  penaltyAreaRadius: LAW1.penaltyAreaRadius,
  penaltyMark: LAW1.penaltyMark,
  secondPenaltyMark: LAW1.secondPenaltyMark,
  cornerArcRadius: LAW1.cornerArcRadius,
  /** Players may run a little outside the lines (run-off area); the ball is dead once fully across. */
  runOff: 1.6,
} as const

/**
 * Arena surroundings the ball can hit after leaving the court (presentation only: the ball is already
 * out of play). Shared with the renderer so the boards are drawn where the ball bounces.
 */
export const ARENA = {
  /** Advertising boards behind the goal lines and along the touch lines (inner faces). */
  boardEndY: COURT.halfLength + 4 - 0.06,
  boardSideX: COURT.halfWidth + 3.6 - 0.06,
  boardHeight: 0.85,
  /** Hall end walls and the front of the stands, for balls flying over the boards. */
  endWallY: COURT.halfLength + 8 - 0.15,
  sideWallX: COURT.halfWidth + 5,
  restitution: 0.45,
  /** Tangential speed kept on impact. */
  friction: 0.85,
} as const

/** Post centre offset from the court centre line along x (inner goal width + half a post). */
export const POST_X = COURT.goalHalfWidth + COURT.postSize / 2
/** Posts sit on the goal line; their centres are half a post behind it. */
export const POST_Y = COURT.halfLength + COURT.postSize / 2
export const POST_RADIUS = COURT.postSize / 2
export const CROSSBAR_Z = COURT.goalHeight + COURT.postSize / 2

export const BALL = {
  radius: 0.1,
  gravity: 9.81,
  /** Constant rolling deceleration on the floor (m/s^2). Futsal balls are heavy and roll "dead". */
  rollingDecel: 1.6,
  /** Linear rolling drag (1/s), adds speed-proportional loss. */
  rollingDrag: 0.12,
  /** Quadratic air drag coefficient (1/m). */
  airDrag: 0.012,
  /** Vertical restitution on floor bounce (futsal ball: low bounce). */
  restitution: 0.42,
  /** Horizontal speed retained per bounce. */
  bounceFriction: 0.88,
  /** Below this downward speed the ball stops bouncing and rolls. */
  minBounceSpeed: 0.9,
  postRestitution: 0.65,
  /** Max distance travelled per collision substep (continuous collision approximation). */
  maxSubstepDistance: 0.05,
  maxSubsteps: 16,
  /** Lateral acceleration per unit spin per unit speed (curve). */
  magnus: 0.05,
  spinDecay: 1.2,
} as const

export const PLAYER = {
  radius: 0.32,
  goalkeeperRadius: 0.38,
  /** Reach of the goalkeeper's hands/legs for saves. */
  goalkeeperReach: 0.95,
  /** Extra reach when diving at a shot (aiState 'save'); saves at full stretch are harder. */
  goalkeeperDiveReach: 1.25,
  /** Keeper movement speed cap (m/s): a keeper cannot sprint across the goal like an outfield player. */
  goalkeeperMaxSpeed: 5,
  /** Reaction delay to a shot (s), from the reflexes attribute (worst..best). */
  goalkeeperReaction: [0.3, 0.14] as const,
  goalkeeperReachHeight: 2.35,
  /** Lateral shuffle keeps most of the keeper's speed (keepers are trained to move sideways). */
  goalkeeperShuffleFactor: 0.92,
  /** Normal (jog/run) speed range from the sprint-speed attribute. */
  runSpeed: [3.6, 4.6] as const,
  sprintSpeed: [6.2, 7.8] as const,
  acceleration: [9, 14] as const,
  deceleration: 18,
  turnRate: [9, 15] as const,
  /** Human-controlled player: faster turning and acceleration for immediate response to the stick. */
  humanTurnBoost: 1.9,
  /**
   * A carrier with an opponent tight on his back (within `pinnedRange` m, behind or beside him) turns with the
   * ball this much slower: [plain turn, turn with a sole feint]. Turning a man who is on your back
   * takes time (and the ball is exposed meanwhile); a feint gets round him more often.
   */
  pinnedRange: 1.5,
  pinnedTurn: [0.3, 0.6] as const,
  /** ...and moves at most this share of his speed until he has come round. */
  pinnedSpeed: 0.45,
  /**
   * A turn into the man (for `pinnedSpeed` and the exposed ball): the way he goes points this much
   * (cosine) towards the man's side; a sideways step along with him is not one.
   */
  pinnedTurnTowards: 0.25,
  humanAccelBoost: 1.2,
  /**
   * The human player's top sprint speed: with his quicker turns and acceleration a full-speed sprint
   * made him too strong in attack and defence (the computer's sprint is unchanged).
   */
  // (0.95 from 0.9, 2026-12-13, the user: a little more pace, now that a turn at a sprint loses the ball.)
  humanSprintFactor: 0.95,
  /**
   * Human: the running direction itself bends towards the stick (a curve that keeps speed) at up to
   * this rate (rad/s), limited by a realistic sideways acceleration (m/s²): a sprinter curves wide, a
   * jogging player turns tight.
   */
  humanSteerRate: 6,
  humanLateralAccel: 10,
  /** Human: stopping when the stick is released (m/s²). */
  humanDeceleration: 24,
  soleSpeed: 1.7,
  /** Without the ball, the sole button is a jockey: this pace (m/s), facing the ball (X1.7). */
  jockeySpeed: 3.2,
  withBallSpeedFactor: 0.9,
  /** Sprinting with the ball is clearly slower than without it (plus up to 0.06 from dribbling). */
  withBallSprintFactor: 0.84,
  /** The human player's extra acceleration counts only in part with the ball at his feet. */
  humanAccelBoostOnBall: 1.1,
  /** Speed multiplier when moving sideways/backwards relative to facing. */
  backpedalFactor: 0.72,
  /** Players may touch the ball up to this height. */
  ballContactHeight: 0.75,
  kickCooldown: 0.25,
  tackleCooldown: 0.8,
  tackleDuration: 0.3,
  switchCooldown: 0.25,
} as const

/** Ball held in the keeper's hands: carried in front of the chest. */
export const HANDS = {
  /** Ball held at chest height in front of the keeper (underside height; arms reach it with bent elbows). */
  forward: 0.3,
  height: 0.98,
  /** A human keeper may hold the ball this long before the AI distributes it. */
  holdLimit: GAME_RULES.goalkeeper.ownHalfControlLimit,
} as const

/**
 * Fouls in challenges (a direct free kick). A failed tackle is a foul with `failedTackle` chance, more
 * from behind the carrier and for a poor tackler; a ball won in close contact is a foul instead with up
 * to `contactSteal` chance (`contactSide` of it from the side or the front), and the loser of an even
 * race for a loose ball fouls the winner with up to `looseBall` chance. About 3-5 fouls a team in
 * an AI match (the user's choice). Not called in the offender's own penalty area (the
 * penalty arrives with the accumulated fouls) nor in a Lab drill.
 */
export const FOUL = {
  failedTackle: 0.2,
  /** A tackle that wins the ball is a foul rarely (through the man rather than the ball). */
  wonTackle: 0.04,
  /** Tackler speed (m/s): from the first value up to the second (a full sprint) counts as "at speed". */
  speed: [4.2, 5.6] as const,
  /** Multiplier at full speed (1 + atSpeed). */
  atSpeed: 1.5,
  /** Multiplier through a carrier shielding the ball (his body between the tackler and the ball). */
  shielded: 2.5,
  /** Multiplier per earlier tackle on the same carrier in the run (1 + repeated * n). */
  repeated: 0.8,
  /** Tackles at most this far apart (s) on the same carrier are a run. */
  repeatWindow: 2.5,
  /** At least this chance: a full sprint into a shielding carrier. */
  sprintIntoShield: 0.85,
  /** At least these chances: the second / third (or later) tackle in a run on a shielding carrier. */
  hacking: [0.8, 0.95] as const,
  max: 0.95,
  /** Multiplier for a challenge straight from behind (from the side: 1). */
  fromBehind: 2.5,
  /** Multiplier from the tackling attribute (worst..best). */
  skill: [1.5, 0.6] as const,
  contactSteal: 0.7,
  /** The loser of an even race for a loose ball fouls the winner with up to this chance. */
  looseBall: 0.15,
  contactSide: 0.3,
  /** ...and the ball poked off a carrier turning into the man on his back (`CONTROL.exposedTurn`). */
  exposedTurn: 0.1,
} as const

/**
 * Physical play (the user, 2026-12-09: block, push, lean on a man, get in the way of a run), between two
 * opponents in body contact in open play. Near the ball (within `playingDistance` m of either, or one
 * of them on it) running side by side for a loose ball or a pass is a fair shoulder charge: the stronger
 * man moves the other off his line; barging in from behind is a pushing foul. Away from the ball, stepping into a runner's way
 * slows him and is now and then a blocking foul (a man standing still in his way is a fair screen). A
 * defender tight on the back of a carrier pulling away slows him (holding); held on for long it is a
 * foul. Each contact spell is judged once for a foul (`spellGap`). Not in a Lab drill; no foul is
 * called in the offender's own penalty area (no penalty from a shoulder charge).
 */
export const PHYSICAL = {
  playingDistance: 2.5,
  /** Contact: the bodies within this of touching (m). */
  contactSlack: 0.06,
  /** A new contact spell after this long apart (s). */
  spellGap: 1,
  /** Shoulder charge: both faster than this (m/s), running within `chargeAlign` (cos) of each other. */
  chargeSpeed: 2.5,
  chargeAlign: 0.6,
  /** The man moved off his line: pushed sideways at this (m/s per s, x the other's share of the weight)... */
  chargePush: 4,
  /** ...and slowed at this rate (1/s, x the share) while they are shoulder to shoulder. */
  chargeSlow: 0.8,
  /** The human's man is moved and slowed x this (a pivot turned past his marker must still get away). */
  chargeHuman: 0.5,
  /** Pushing from behind: barging at more than this (m/s) into a man ahead of him (behindness over `behind`). */
  pushClosing: 3,
  behind: 0.6,
  /** ...a pushing foul this often per spell (cards only for a goal chance or a promising attack stopped). */
  pushFoul: 0.012,
  /** Blocking: a runner faster than this (m/s) off the ball, the man ahead in his way (along > `blockAhead` m). */
  blockSpeed: 3.5,
  blockAhead: 0.15,
  /** The runner is slowed at this rate (1/s) while the man is in his way. */
  blockSlow: 2.5,
  /** A blocking foul this often per spell when the blocker steps into him faster than `blockStep` m/s. */
  blockStep: 1.5,
  blockFoul: 0.025,
  /** Holding: a defender within this (m) on the back of a carrier moving away faster than `holdSpeed`. */
  holdReach: 0.75,
  holdSpeed: 2,
  /** The carrier slowed at this rate (1/s; the human's carrier x `holdHuman`). */
  holdSlow: 0.9,
  holdHuman: 0.5,
  /** Held on longer than this (s): a foul at this rate (per s). */
  holdAfter: 0.5,
  holdFoulRate: 0.15,
} as const

/**
 * A fouled player goes down or stumbles in some fouls, not all, from how hard the foul was (no random
 * draw): severity = behindness + `offenderSpeed` x the offender's speed / 6 m/s + `victimSpeed` x the
 * fouled player's speed / 6 m/s + `card` when a card is shown.
 */
export const FALL = {
  offenderSpeed: 0.6,
  victimSpeed: 0.4,
  card: 0.8,
  /** Severity from which he goes down, and from which he at least stumbles. */
  fallAt: 1.2,
  stumbleAt: 0.65,
  /** Down and up again (s): he cannot move or play the ball meanwhile. */
  fallDuration: 1.8,
  /** Stumbling (s): his movement is slowed to `stumbleSlow`. */
  stumbleDuration: 0.7,
  stumbleSlow: 0.35,
} as const

/**
 * Accumulated fouls, DFKSAF and penalties (7.3). From the sixth direct-free-kick foul of a team in a
 * half every further one is a DFKSAF; a foul in the offender's own penalty area is a penalty.
 */
export const PENALTY_KICK = {
  accumulatedBeforeDfksaf: GAME_RULES.fouls.accumulatedBeforeDfksaf,
  dfksafChoiceDepth: GAME_RULES.fouls.dfksafChoiceDepth,
  /** Everybody but the taker and the defending keeper this far from the ball, behind it (Laws 13-14). */
  distance: OFFICIAL_RULES.restarts.opponentDistance,
  /** The computer kicks once everybody stands legally, or after this long regardless (s). */
  setupMax: 8,
} as const

/**
 * A human keeper with the ball (often just switched to from a defender running back): a direction
 * held towards his own goal is not carried out near it. Kicks and throws aimed back are mirrored to
 * the court within `aimDepth` of his goal line; within `moveDepth` he does not step back with it.
 */
export const KEEPER_SAFETY = {
  aimDepth: 10,
  moveDepth: 6,
} as const

/**
 * Long-range / tight-angle shots and screening ("maski"). With a clear view the keeper deals with
 * almost every shot from 10 m or more (or from a tight angle); a player in his line of sight hides the
 * shot, delays his reaction and makes such shots dangerous.
 */
export const SCREEN = {
  /**
   * Shots from at least this far from the goal centre count as long range (8 from 10, the user
   * 2026-12-07: too many 8-10 m goals without a screen or a deflection).
   */
  longRange: 8,
  /** Shots where the goal mouth subtends less than this angle (radians) count as tight-angle. */
  tightAngle: 0.24,
  /** A player within this distance of the keeper's line of sight screens it. */
  lineWidth: 0.85,
  /** Save probability for an unscreened long-range shot the keeper can reach. */
  clearSave: 0.97,
  /** Save probability for a fully screened one. */
  screenedSave: 0.45,
  /** Extra keeper reaction delay (seconds) for a fully screened shot. */
  reactionDelay: 0.28,
} as const

/** Goalkeeper throw controlled by the player. */
export const THROW = {
  minSpeed: 7,
  /** Maximum speed range from the throwing attribute (worst..best). */
  maxSpeed: [17, 22] as const,
  maxChargeTime: 0.8,
  /** Above this power the throw is overarm (in the air); below it is bowled along the floor. */
  overarmPower: 0.35,
  /** Vertical launch speed range for overarm throws: a longer press gives a higher arc. */
  // (3.6 -> 4.5, release 1.3 -> 1.9 m: thrown overarm from above the head; the user, 2026-12-09, throws
  // too low and slow.)
  minVz: 4.5,
  maxVz: 10.5,
  arcCurve: 1.1,
  releaseHeight: 1.9,
  /** An overarm throw leaves the hand at least this fast (m/s). */
  overarmMinSpeed: 12,
  /** Angular error (radians) from the throwing attribute (worst..best). */
  error: [0.09, 0.015] as const,
} as const

/**
 * The computer's poke (the user, 2026-12-07: it gave the shielding carrier too much room): a defender
 * at the ball stabs it away. Milder than a tackle (fewer fouls); a shielding carrier keeps it more often.
 */
/**
 * The press on the human carrier (the user, 2026-12-08): standing still with the ball for `stillAfter`
 * s, the ball winner goes for the ball itself and stabs at it more often (`stillPoke`); turning his back
 * with the ball in his attacking half, the defender goes tight on his back (`backTight` m) and stabs at
 * it more often (`backPoke`).
 */
export const HUMAN_PRESS = {
  stillSpeed: 0.8,
  stillAfter: 1.0,
  stillPoke: 0.5,
  backTight: 0.45,
  /** ...and this far round on the ball side (m), the ball in front of him within a stab. */
  backRound: 0.6,
  backPoke: 0.3,
  /** Stab reach (m) round a human with his back turned in his attacking half (the ball in front of him). */
  backReach: 1.0,
  /** Surfing on the sole this long (s): the defender goes for the ball, a foul `surfFoul`, a caution `surfCaution`. */
  surfAfter: 0.8,
  surfPoke: 0.5,
  surfFoul: 0.45,
  surfCaution: 0.2,
  /**
   * Sprinting across with the ball this long (s) is surfing too (the user, 2026-12-08: he ran past an
   * over-committing defender, side to side at a sprint): the defender keeps goal-side of where he is
   * going (movement.ts) and stabs even at speed: a foul `sprintFoul`, a caution `sprintCaution`.
   */
  sprintAfter: 0.6,
  sprintFoul: 0.3,
  sprintCaution: 0.05,
} as const

/**
 * Defending against the human team (the user, 2026-12-13: too much room for the carrier and for the
 * men off the ball; always between the man and the middle of our goal, the middle shut; no backs
 * turned, no running sideways, no biting on the side-to-side feint). The presser stands off the human
 * carrier at most `standOff` m (far from goal too), goal-side and `inside` m towards the middle; a
 * surfing carrier he contains there (`surfTight` m) instead of going for the ball; close to him he
 * does not lead the carrier's run and backpedals (at most `backpedal` of his pace) instead of turning
 * his back. A man of the human team is marked `markTight` x as close, `markInside` m (at most) on his
 * inside.
 */
export const HUMAN_DEFENCE = {
  standOff: 1.2,
  inside: 0.3,
  surfTight: 0.6,
  backpedal: 0.68,
  markTight: 0.7,
  markInside: 1,
  /** Near our goal tighter still (the user, 2026-12-13: right in front of goal on him): from `nearFrom`
   * m in, down to x `nearTight` at `nearAt` m (marking and the presser); the presser there `nearPress`
   * m goal-side, in the line of the shot (no inside step: the shot is to be blocked). */
  nearFrom: 14,
  nearAt: 6,
  nearTight: 0.6,
  nearPress: 0.45,
} as const

export const POKE = {
  /** Within this distance of the ball (m), not faster than `maxSpeed` (m/s). */
  reach: 0.8,
  maxSpeed: 4.5,
  /** Chance to try at each decision (about 10 a second) while in reach. */
  decide: 0.15,
  /** Success before the attributes; with the body between him and the ball x shield (strength worst..best). */
  base: 0.5,
  shield: [0.7, 0.45] as const,
  sole: 0.8,
  /** Against a carrier running with the ball (speed over `[0]` m/s) the stab lands less often. */
  dribble: [3, 0.55] as const,
  /** Foul chance of a failed / successful poke (before the from-behind and skill factors). */
  failedFoul: 0.05,
  wonFoul: 0.015,
} as const

/**
 * X1.2 independent ball: the carrier's ball is never steered or held; it rolls (`stepBall`) and a touch
 * is one impulse when it is within `reach` m of him (ball control worst..best; on the sole `soleReach`),
 * at most every `interval` s by mode. A touch pushes it `extra` m/s faster than his pace in the wanted
 * direction (dribbling worst..best): the separation comes from that and the rolling friction. Aim error
 * `spread` rad (ball control), plus `turnSpread` per rad of redirect at full sprint pace (agility
 * 1.15..0.85) and `behindSpread` for a ball behind him. A ball already rolling his way (within `onLine`
 * rad) and more than `ahead` m in front is left to run. No direction (a move intent under `still`):
 * a trap that keeps `trapKeep` of its pace relative to him (sole: 0). Over
 * `loseDistance` m away it is a free ball; a pass or shot pressed with it out of kicking reach waits
 * `kickBuffer` s for it.
 */
export const TOUCH = {
  reach: [0.6, 0.72] as const,
  soleReach: 0.62,
  interval: { close: 0.12, normal: 0.2, sprint: 0.28 },
  extra: {
    close: [0.5, 0.3] as const,
    normal: [1.0, 0.7] as const,
    sprint: [1.0, 0.7] as const,
  },
  spread: [0.12, 0.03] as const,
  turnSpread: 0.25,
  behindSpread: 0.1,
  onLine: 0.35,
  ahead: 0.45,
  /**
   * Without the sprint, a ball within `turnReach` m moving (or lying) more than `turnFrom` rad off his
   * new direction is touched onto his new line, to `turnAhead` m ahead of where he will be in
   * `turnGather` s (aim error `turnError` x the normal `spread`): at once when its run is off his way,
   * after the touch interval when it only lies off his line; then the close touch interval.
   */
  turnReach: 1.05,
  turnFrom: 0.5,
  turnGather: 0.28,
  turnAhead: 0.5,
  /** The turn touch's aim error: x the normal `spread` (2 felt a little glued, the user 2026-12-16). */
  turnError: 3,
  /** A touch on a ball `lat` m off his line is aimed back by `lineBack` rad per m, at most `lineMax`. */
  lineBack: 0.6,
  lineMax: 0.25,
  /**
   * On the sole with no direction and an opponent within `shieldFrom` m, the ball is rolled (at most
   * `shieldRoll` m/s) to `shieldBehind` m on the far side of his body from the opponent (X1.3).
   */
  shieldFrom: 3,
  shieldRoll: 1.6,
  shieldBehind: 0.32,
  /**
   * A touch of his own (X1.5, the right stick): the ball is pushed off his own pace to roll about
   * `flickLength` m from him that way (`flickSlowing` m/s² as it rolls; aim error `turnError` x
   * `spread`); asked while out of reach it waits
   * `flickBuffer` s; after it the automatic touches leave the ball alone for `flickHold` s.
   */
  /** At a sprint (over `sprintBackSpeed` m/s) no touch is made more than `sprintBackFrom` rad off his run. */
  sprintBackFrom: 1.75,
  sprintBackSpeed: 3,
  /**
   * The human's sprint (the user's video, 2026-12-21: the ball rolled beside him out of reach and over the
   * line): a ball leaving his line (`driftMax` in `driftLook` s) by a turn of at most `sprintTurnMax` rad is
   * touched back onto it at once, at a stretch of `sprintReach` m, at most every `sprintTurnGap` s.
   */
  sprintTurnMax: 1,
  sprintReach: 0.95,
  sprintTurnGap: 0.1,
  /**
   * A sharper turn at a sprint (the user's third video, 2026-12-21: the ball ran away in most of them):
   * the human's man cuts it with him this often (by his ball control), else it rolls on the old way.
   */
  sprintCut: [0.65, 0.92],
  /**
   * With an opponent within `sprintCutMan` m, or less than `sprintCutAgain` s after the last one, that
   * chance is multiplied by `sprintCutHard`: weaving at a sprint past a man still loses it (the user,
   * 2026-12-13). From under `sprintBackSpeed` m/s (a turn from a stand) nothing changes.
   */
  sprintCutMan: 2.2,
  sprintCutAgain: 2.5,
  sprintCutHard: 0.3,
  /** The "already rolling his way" skip only while it stays within `driftMax` m of his line `driftLook` s on. */
  driftLook: 0.3,
  driftMax: 0.2,
  flickLength: 1.3,
  /** A carrier's ball out of his own reach: the human's man nearer it pokes it loose from this far (m, X1.7). */
  pokeReach: 0.85,
  /**
   * The human's first touch with the stick held (X1.6): taken `normal` m his way off his pace,
   * `sprint` m with RT held (by how far it is pressed), dead with the sole; aim error `spread` rad
   * (first touch worst..best), x (1 + the ball's pace / `paceFor` m/s), x (1 + `turnFactor` x the
   * share of a half turn it is taken round by).
   */
  first: { normal: 0.6, sprint: 1.8, spread: [0.3, 0.06], paceFor: 12, turnFactor: 1 },
  flickSlowing: 1.9,
  flickBuffer: 0.3,
  flickHold: 0.4,
  /** A ball less than this far (m) in front of his run is touched on at once, touch interval or not. */
  overrun: 0.15,
  /** A touch on a ball behind him gets it level with him in about this many seconds. */
  catchUp: 0.15,
  still: 0.2,
  trapKeep: 0.3,
  loseDistance: 2.2,
  kickBuffer: 0.5,
  /** A computer carrier does not sprint with an opponent this close (m) in front of him. */
  aiCalm: 4,
} as const

/**
 * The computer's 2 v 0 (X1.2): with the mate not yet ready and the lane open, the carrier carries on
 * (rather than shooting) while the keeper is over `carryKeeper` m off and the goal over `carryGoal` m;
 * the mate need not be a moment away while the goal is still over `waitFrom` m. (Before: keeper 3 m,
 * goal 4.5 m, the mate always a moment away.)
 */
export const TWO_ON_KEEPER = { carryKeeper: 2.2, carryGoal: 3.5, waitFrom: 7 } as const

export const CONTROL = {
  /** Distance from player centre at which a free ball can be controlled. */
  pickupRadius: 0.52,
  /**
   * A computer defender and the opponents' pass: the ball (its centre) touches his legs within this
   * distance — a leg either side of him plus the ball. With a foot put out to cut the pass a bit more.
   */
  defenderLegs: 0.34,
  defenderFootOut: 0.46,
  /** Dribble: ball offset in front of the player at rest and per m/s of speed. */
  dribbleOffset: 0.34,
  dribbleOffsetPerSpeed: 0.025,
  soleOffset: 0.26,
  /** Control is lost if the ball drifts further than this from its owner. */
  loseDistance: 1.3,
  /** Relative speeds below this are always controlled cleanly. */
  cleanControlSpeed: 12,
  /**
   * An opponent stepping into a pass controls it cleanly only below this speed; a firmer ball
   * striking him often bounces off (see the first touch).
   */
  opponentCleanSpeed: 8.5,
  /** Relative speeds above this cannot be controlled (ball deflects). */
  maxControlSpeed: 22,
  /** Base steal rate per second for an opponent touching the dribbled ball. */
  stealRate: 3.2,
  tackleStealChance: 0.75,
  inputBufferTime: 0.13,
  /** Sprint dribbling is touch-based: above this speed the ball is knocked ahead in touches. */
  touchDribbleSpeed: 5.2,
  /** An opponent's shot faster than this (relative) rebounds off an outfield player (a block). */
  blockControlSpeed: 6,
  /** Next touch only when the ball is back within this distance in front of the feet. */
  touchReach: 0.5,
  /** A computer carrier's sprint touch runs this much faster than he does (m/s, dribbling worst..best;
   * was 1.7..1.1: the ball ran too far ahead, the user 2026-12-12). */
  sprintKnock: [1.2, 0.7] as const,
  /** ...the human's (x 0.6, see the dribble) and in a Lab drill as before (the drills are timed on it). */
  drillSprintKnock: [1.7, 1.1] as const,
  /** Minimum time between sprint touches (s). */
  touchInterval: 0.24,
  /**
   * The human's sprint dribble: the ball further than this (rad) off where he faces, within `kickReach`,
   * is touched back in front of his feet, to `sprintGatherAhead` m ahead of where he will be in
   * `sprintGather` s (else it rolled on beside him after a turn).
   */
  sprintSideAngle: 0.5,
  sprintGather: 0.2,
  sprintGatherAhead: 0.4,
  /** Between touches the ball rolls at this fraction of the runner's speed, so he catches it up. */
  touchRollRatio: 0.93,
  /** A knocked-ahead ball is lost beyond this distance (was 2.3, then 1.6: a ball a few metres ahead
   * still "travelled with" its carrier, the user 2026-12-11 and 12-12). */
  touchLoseDistance: 1.3,
  /** Between touches the ball is steered (drifts into his line, keeps his pace) only this close (m);
   * further out it just rolls. */
  touchSteerReach: 0.9,
  /** A received ball (outfield, on the floor) is cushioned: at most this fast (m/s) relative to the
   * receiver after the first touch, else a firm pass rolled on metres ahead while counted as his. */
  receiveCushion: 1.8,
  /** Opponents win a ball that is away from the dribbler's feet much more easily. */
  looseBallStealFactor: 3,
  /** Shielding: steal rate factor when the dribbler's body is between the opponent and the ball. */
  shieldFactor: [0.5, 0.2] as const,
  /**
   * The human player charging into the carrier at full sprint (faster than `chargeSpeed`): his
   * close-contact steal rate is multiplied by this (a sprint overruns the ball; a tackle is unaffected).
   */
  chargeSpeed: 4.5,
  humanChargeStealFactor: 0.5,
  /**
   * A carrier turning on a man tight on his back (`turningAgainst`): that man reaches the ball from
   * this far (m) and wins it at this multiple of the steal rate (no shielding) until the turn is done.
   * Not while he turns with a sole feint (slower, but the ball stays away from the man).
   */
  exposedTurn: { reach: 1.05, rateFactor: 4 },
  /** The carrier's ball is never further round than this from where he faces (rad; at his side).
   * (Was 1.4: the ball was off at his side, the user 2026-12-12.) */
  frontAngle: 1,
  /** A computer carrier kicks the ball (a pass, a shot) only with it this close to him (m). */
  kickReach: 0.8,
} as const

/**
 * A livelier ball (the user, 2026-12-09: the ball was glued to the carrier's feet and a misplaced pass
 * always went to an opponent). Jogging with the ball, a computer carrier plays it in touches as he does at a
 * sprint; a touch with an opponent close by is now and then a heavy one that runs away from him; a
 * teammate's firm pass received under pressure may bounce off the foot; the computer's passes have a
 * pace error; an opponent at the edge of his reach only gets a touch on a firm pass.
 * Not in a Lab drill, not for the keeper.
 */
export const LIVELY_BALL = {
  /** Jogging faster than this (m/s), facing within `jogAlign` rad of where he runs: touches. */
  jogSpeed: 3.2,
  jogAlign: 0.5,
  /** A jog touch is this much faster than he runs (m/s, dribbling worst..best), the next one only with
   * the ball back within `jogReach` m in front of him (it runs 0.2-0.3 m further out between touches). */
  jogExtra: [1.2, 0.8] as const,
  jogReach: 0.4,
  /** Touches only with the ball at least this far in front of him and at most this far to his side (m). */
  jogMinAhead: 0.2,
  jogMaxSide: 0.25,
  /** An opponent within this (m) of the carrier at a touch: the touch may be heavy... */
  heavyPressure: 1.3,
  /** ...this often at the closest (ball control worst..best), x (1 + `heavyTired` x tiredness). */
  heavyChance: [0.04, 0.008] as const,
  heavyTired: 1,
  /** The human's carrier (sprint touches only): x this (the fun stays; 0.5 felt too loose, the user). */
  heavyHuman: 0.3,
  /** A heavy touch runs this much faster than he does (m/s) and this far off line (rad, sd). */
  heavyExtra: [1.5, 2.5] as const,
  heavyAngle: 0.3,
  /** He cannot touch it again for this long (s). */
  heavyGap: 0.45,
  /** A teammate's pass with an opponent within `receivePressure` m of the receiver, faster than
   * `receiveFrom` m/s relative: a heavy first touch up to this often (first touch worst..best) at 12 m/s. */
  receivePressure: 1.5,
  receiveFrom: 6,
  receiveChance: [0.3, 0.06] as const,
  /** The computer's passes: pace error (sd as a fraction of the pace, passing worst..best) x (0.6 + pressure). */
  paceError: [0.12, 0.03] as const,
  /**
   * The computer's pass played off his body (measured 2026-12-11: a third of its passes went more than
   * 90 degrees, one in eight more than 135, from where he faced, as accurate and firm as a pass in front
   * of him): beyond `offBodyFrom` rad the angle error grows up to x (1 + `offBodyAngle`) and the pace
   * error up to x (1 + `offBodyPace`) for a ball played straight behind him.
   */
  offBodyFrom: 1,
  /**
   * The computer's pass completion against the human was nearly 100 % for every player (the user,
   * 2026-12-12; top-level futsal is about 75-85 %): a pass is now and then a poor one, this often
   * (passing worst..best) x (1 + `misplacePressure` x pressure) x (1 + length / `misplaceLength` m)
   * x 2 played off his body, at most `misplaceMax`; it goes `misplaceAngle` rad off line, its pace
   * scaled by 1 + `misplacePace` (mostly underhit). Only the computer team playing against a human.
   * (Was [0.12, 0.05], no cap, 0.2-0.4 rad, pace +-30 %: too many balls out over the touch line and
   * about one shot a game, the user 2026-12-12.)
   */
  misplace: [0.07, 0.025] as const,
  misplaceMax: 0.14,
  misplacePressure: 1.2,
  misplaceLength: 14,
  misplaceAngle: [0.12, 0.26] as const,
  misplacePace: [-0.3, 0.08] as const,
  offBodyAngle: 3,
  offBodyPace: 1.5,
  /** An opponent reaching for a pass beyond this fraction of his reach controls it cleanly only below
   * `edgeCleanSpeed` m/s (relative); a firmer ball comes off his foot. */
  edgeReach: 0.7,
  edgeCleanSpeed: 7,
} as const

/**
 * The computer's shots (the user, 2026-12-09: too many from 10-11 m, even one on one, easy to cover;
 * a better chance should be worked first). In range (worst..best finishing) he shoots; with space in
 * front and pressure below `takeInPressure` he takes it in to `takeInTo` m first.
 */
export const SHOOTING = {
  range: [7.5, 9.5] as const,
  takeInPressure: 0.4,
  takeInTo: 6.5,
  /** A first-time strike from up to this far (m); further out only free (nobody within `firstTimeFreeGap`). */
  firstTime: 9.5,
  /** ...through on goal (nobody in the way) only from this close: else he takes it in. */
  firstTimeThrough: 7,
  firstTimeFreeGap: 2.5,
  firstTimeFreeLane: 1,
  /** ...the free first-time strike from at most this far (m; was 12: long shots the keeper simply
   * gathered, the user 2026-12-12). */
  firstTimeFreeMax: 12,
  /** A shot after a dribble past his man only from this close (m; was 9). */
  challengeShot: 8,
} as const

export const PASS = {
  /** AI passes to feet arrive this fast (firm passes, controlled cleanly by a teammate). */
  arrivalSpeed: 9,
  /** The human player's assisted passes: a quick tap arrives this fast at the receiver... */
  humanArrivalSpeed: 8.7,
  /** ...and a fully charged pass this fast (always along the floor). */
  humanMaxArrivalSpeed: 15,
  /** Holding the pass button this long gives full power. */
  chargeTime: 0.7,
  throughArrivalSpeed: 7.5,
  /** Kick-in / corner routine: the ball to the shooter arrives this fast. */
  setPieceArrival: 10,
  minSpeed: 7.5,
  maxSpeed: 22,
  maxAngleErrorRad: 0.07,
  assistConeCos: Math.cos((65 * Math.PI) / 180),
  /** Semi-assisted passing only picks a teammate within this angle of the input. */
  semiAssistConeCos: Math.cos((28 * Math.PI) / 180),
  /** Manual passing: power of a quick tap; holding the button charges up to full power. */
  manualDefaultPower: 0.3,
  manualMaxChargeTime: 0.7,
  throughLead: 3.5,
} as const

/**
 * The chip (the through-pass button): a dink lifted with the toe — slow and high, not much power. A
 * quick tap lifts it over an opponent a couple of metres away; holding longer lifts it
 * higher (up to about 4.8 m) and further (see the chip balance note on CHIP).
 */
/** The human player's pass along the floor to a teammate whose marker stands in its way. */
/** Receiving a pass with an opponent close by: the receiver attacks the ball (user, 2026-12). */
/**
 * The human's man in the way of the opponents' lifted ball at body height (the user, 2026-12-08: he
 * could not cut out a chip until it was on the floor): within `reach` m and below `maxHeight` m he
 * gets to it, below `chestHeight` m chesting it down this often (first touch worst..best), else a
 * header or a touch off his body, away from them.
 */
export const AIR_TOUCH = {
  reach: 0.75,
  maxHeight: 2.0,
  chestHeight: 1.5,
  chestControl: [0.45, 0.85] as const,
} as const

export const RECEIVE = {
  /** An opponent within this (m) of the receiver or his meeting point makes the pass contested. */
  contested: 3,
  /** A contested receiver aims up to this far (m) up the ball's path from the meeting point. */
  attack: 1.2,
  /** A computer receiver of a pass on its way turns this much quicker (x the turn rate). */
  turnBoost: 1.6,
  /** ... and accelerates this much harder. */
  accelBoost: 1.25,
} as const

export const MARKED_PASS = {
  /**
   * Marker within this distance (m) of the receiver. (Was 2: a defender a runner had just got past,
   * left 2.5 m off him in the passing lane, then won every ball to the runner's feet; user, 2026-12.)
   */
  distance: 3,
  /** The marker is on the ball's way: within this (m) of the line to the receiver. */
  lane: 2, // (was 1.5: a man running across just outside it still cut out every such ball)
  /** How often the receiver gets to it before his marker. */
  receiverWins: 0.3,
} as const

/** A ball that does not come quite to a player: the stretch for it, and contests for a loose ball. */
export const LOOSE_BALL = {
  /** The receiver stretches for a ball passing him within this distance (m; worst..best agility). */
  stretch: [0.75, 1.0] as const,
  /** ...and brings it under control this often (first touch); otherwise he gets a toe to it. */
  stretchControl: [0.6, 0.92] as const,
  /**
   * A slow loose ball (at most `reachSpeed` m/s past him) this near (m) is taken with an outstretched foot
   * by the man nearest to it (the user's video, 2026-12-21: it lay half a metre off him and nobody took it).
   */
  reach: 0.85,
  reachSpeed: 4,
  /** Two opponents this near (m) to a loose ball, arriving within `even` seconds: a contest. */
  contestDistance: 1.4,
  even: 0.2,
  /** The loser cannot play it for this long (s). */
  lostFor: 0.6,
  /** The winner this near (m) takes it at once (X1). */
  contestTake: 1.0,
} as const

/**
 * Chip balance (2026-12): a tap rises over the head (about 1.8 m) of an opponent 1.5-3 m away, not just
 * over a leg (a low dink was headed or cut out unless the opponent stood right in front); a full press
 * is a little lower than before and travels further, so the ball is quicker over the ground; the aim
 * is less exact (`passError`) so it is not a sure way past the defence.
 */
/*
 * (2026-12-09, the user: chips still looked like slow motion. A chip is a quick lift: a small one just
 * over a leg, slower than a pass along the floor but not hanging in the air. So the apex is lower
 * (2.3-3.6 -> 1.2-2.6 m) and a short one stays flat (`apexPerMetre`): the ball is quicker over the
 * ground, and a man in its way can get to it at body height. The over-the-head tap above is replaced.)
 */
export const CHIP = {
  minApex: 1.2,
  /** (Was 4.8: a full chip hung in the air for two seconds; the user, 2026-12-08. 3.6 -> 2.6, 2026-12-09.) */
  maxApex: 2.6,
  /** ...and never higher than `apexBase` + this x its length (m): a short chip is a flat one. */
  apexBase: 0.6,
  apexPerMetre: 0.2,
  minDistance: 4,
  maxDistance: 14,
  chargeTime: 0.8,
  /** Angular error (radians) from the passing attribute (worst..best): lob shot, lofted through ball. */
  error: [0.08, 0.02] as const,
  /** The chip pass's angular error (worst..best passing). */
  passError: [0.1, 0.035] as const,
} as const

export const SHOT = {
  maxSpeed: 29,
  /** Holding the button longer than this fires a full-power shot automatically. */
  maxChargeTime: 0.75,
  /** The human player's press up to this long (s) is a tap: the placed shot. */
  tapTime: 0.1,
  aimInsidePost: 0.32,
  /** A tap (power up to this) is a quick, low, placed shot into the corner. */
  placedMaxPower: 0.32,
  /** Placed shots aim closer to the post and travel at this speed range (skill worst..best). */
  placedInsidePost: 0.22,
  placedSpeed: [19, 23] as const,
  /** Underside height of a placed shot at the goal (skims just above the floor). */
  placedHeight: 0.08,
  /** Height at the goal for a full charge: over the 2 m crossbar. */
  fullChargeHeight: 2.85,
  /** Heavy futsal ball: height grows slowly with charge at first (exponent > 1). */
  heightCurve: 1.7,
} as const

/** Shots from the side, struck outside the penalty-area arc. */
export const SIDE_SHOT = {
  /** Save chance once the keeper reaches the ball (unless it goes into the near top corner). */
  save: 0.95,
  /** Ball higher than this at the line on the near-post side counts as the near top corner. */
  nearTopHeight: 1.3,
} as const

/** Save bonus for a keeper who had come off his line to narrow the angle when the shot was struck. */
export const KEEPER_NARROW = {
  /** Metres off the line from which the bonus starts (full bonus 0.8 m further out). */
  from: 1.4,
  bonus: 0.12,
} as const

export const RESTART = {
  /** Opponent distance at kick-ins, corners and free kicks (metres). */
  opponentDistance: GAME_RULES.restarts.opponentDistance,
  celebrationTime: 2.6,
  /** Goal celebration: together for this long (s), and at the latest over after this long. */
  celebrateTogether: 1.5,
  celebrateMax: 8,
  minRestartDelay: 0.8,
  /** Kick-ins and corners must be taken within this time once the taker is ready. */
  kickTimeLimit: GAME_RULES.restarts.timeLimit,
  /**
   * After the ball goes out it keeps flying (to the boards, bouncing back) before it is placed on the
   * restart spot: at least the minimum time, then once it has slowed down, at most the maximum.
   */
  outFlightMin: 1.0,
  outFlightMax: 3.2,
  outSettledSpeed: 1.5,
  /** After this long a player still out of position for a kick-off is walked back automatically. */
  kickoffGrace: 6,
} as const

/**
 * End of a half or of the match: the players stop for the timekeeper's siren, then jog off the court at the halfway line on
 * the bench side (sim x < 0) and wait there in two short lines; the break or result screen follows
 * after `walkOff` seconds.
 */
/**
 * Cautions and sendings-off (7.4), decided from the foul itself (no random draw): a reckless foul
 * from behind or a last man stopping a promising attack is a caution; a last man denying an obvious
 * goal-scoring opportunity outside his area a sending-off; a second caution too. Keepers are not
 * booked (simplification). Tuned to about 0.5-1 caution a team per AI match (the user's choice).
 */
export const CARDS = {
  /** `behindness` of a reckless challenge (1: straight from behind). */
  recklessBehind: 0.95,
  /** Obvious goal-scoring opportunity: the fouled player this close to the goal and this central. */
  dogsoDistance: 13,
  dogsoWidth: 6,
  /** Promising attack stopped by the last man: the fouled player this close to the goal. */
  promisingDistance: 20,
  /** Playing time a team plays short after a sending-off (Law 3). */
  reductionSeconds: GAME_RULES.discipline.sendOffReductionSeconds,
  /** A team never goes below this many on the court (else no sending-off, a caution only). */
  minOnCourt: GAME_RULES.players.minOnCourt,
  /** Where a sent-off player waits: beyond the bench-side touch line, in his own half. */
  benchX: -(COURT.halfWidth + 3.2),
  benchY: 4,
}

/**
 * Stamina (7.6), 1 = fresh, per second of real time (the game's halves are short: a player who stays
 * on for a whole three-minute half tires as in a real two-to-four-minute futsal shift). The first
 * `reserve` of it costs nothing (`fatigue`), so a fresh player's first minute or so is unchanged.
 */
export const STAMINA = {
  /** Drain per second sprinting faster than `sprintSpeed`, or running faster than `runSpeed` (m/s). */
  sprint: 0.005,
  run: 0.002,
  sprintSpeed: 4.5,
  runSpeed: 2.5,
  /** Recovery per second walking, standing or in a stoppage; on the bench. */
  recover: 0.0015,
  bench: 0.01,
  /** Added at half-time, on the court and on the bench. */
  halftime: 0.3,
  /** The drain from the endurance attribute (worst..best). */
  endurance: [1.3, 0.7] as const,
  /** Keepers tire this much less. */
  keeper: 0.25,
  min: 0.25,
  /** Stamina above 1 - reserve has no effect. */
  reserve: 0.15,
} as const

/**
 * Shift stamina: a shift of fast play lasts about 4-6 official minutes (the shown clock; rates per official
 * second, so the same at every half length), then the player wants a rest on the bench.
 */
export const SHIFT = {
  /** Drain per official second of open play: sprinting, running, otherwise (still playing). */
  sprint: 0.0045,
  run: 0.0022,
  play: 0.00085,
  /** Recovery per official second in a stoppage on the court; on the bench. */
  recover: 0.003,
  bench: 0.012,
  min: 0.1,
  /** Shift stamina above this has no effect. */
  free: 0.5,
} as const

/** Stamina meters: yellow (tiring) and red (substitute him) levels, overall and shift. */
export const TIRED = {
  stamina: { yellow: 0.75, red: 0.6 },
  shift: { yellow: 0.5, red: 0.3 },
} as const

/**
 * How tired a player plays, 0 (worn out) .. 1 (fresh): his overall stamina with the first
 * `STAMINA.reserve` spent for free, or his shift stamina below `SHIFT.free`, whichever is lower.
 */
export function fatigue(stamina: number, shift = 1): number {
  return Math.min(1, stamina / (1 - STAMINA.reserve), shift / SHIFT.free)
}

/**
 * The human's sprint button (the user, 2026-12-13: nobody runs flat out for long). Held while he runs
 * faster than `STAMINA.runSpeed`, it drains his shift stamina by `shift` per second of the shown game
 * clock (endurance not counted) and his overall stamina a little more than a computer sprint, so `seconds` of it in one go
 * takes a fresh man's shift meter into the red; shorter bursts cost the same per second, so he has a
 * few. (Until 2026-12-21 a red meter took the sprint's extra pace away; now see `TIRED_PLAY`.)
 */
export const HUMAN_SPRINT_COST = {
  /** (10 -> 14: the meter ran out too soon with the sprint held, the user 2026-12-16, X1 branch; -> 40,
   * 2026-12-21, again too soon: with a 3-minute half 14 was two real seconds.) */
  seconds: 40,
  shift: (1 - TIRED.shift.red) / 40,
  /** (Per real second, x the endurance drain; 0.03 by the shown clock drained it far too much, the
   * user, 2026-12-13: he runs again after a rest on the bench. 0.008 -> 0.006, 2026-12-16.) */
  stamina: 0.006,
} as const

/**
 * Breakaway (the user, 2026-12-16, X1 branch): the human's man on the ball in their half with no
 * outfield opponent nearer their goal than `goalSide` m behind him, the sprint held, keeps his sprint's
 * full pace until he lets the button go or the move is over (the ball no longer his or his touch's,
 * or play stops): a red meter does not take the pace away and the shift meter does not slow him. The
 * meters still drain.
 */
export const BREAKAWAY = { goalSide: 0.5 } as const

/**
 * A pass to the human team's keeper (the user, 2026-12-16, X1 branch): control goes to him once the
 * ball is `before` s from him and at least `after` s after the kick (given at the kick, the stick still
 * held from the pass walked him off his line into own goals; until it arrived was too late).
 */
export const KEEPER_HANDOVER = { after: 0.35, before: 0.6 } as const

/** Our keeper given with the stick held: it is ignored until let go or turned this far (rad) away. */
export const KEEPER_STALE_STICK = 0.8

/** How tired he runs (`fatigue`); on a breakaway his shift meter does not count (`BREAKAWAY`). */
export function paceFatigue(p: { stamina: number; shift: number; sprintKept?: boolean }): number {
  return p.sprintKept ? fatigue(p.stamina) : fatigue(p.stamina, p.shift)
}

/** Either stamina meter is red (`TIRED`). */
export function isRed(stamina: number, shift: number): boolean {
  return stamina < TIRED.stamina.red || shift < TIRED.shift.red
}

/**
 * What tiredness costs (the user, 2026-12-21: substitutions are needed, but a tired man keeps his top
 * speed). At `fatigue` 0: his acceleration x `accel`, the aim errors of his touches, passes and shots x
 * `error`, and his sharp turns at a sprint keep the ball x `cut` as often; in proportion before that.
 */
export const TIRED_PLAY = { accel: 0.55, error: 2, cut: 0.2 } as const

/** A `TIRED_PLAY` factor at the player's tiredness (1 when fresh). */
export function tiredFactor(p: { stamina: number; shift: number }, worst: number): number {
  return worst + (1 - worst) * fatigue(p.stamina, p.shift)
}

/**
 * Run-up (the user, 2026-12-07): a shot at a penalty, a DFKSAF or a direct free kick is not struck from
 * a standstill: the taker steps back `back` m for `backTime` s and runs into the ball (intent `inSpeed`),
 * then strikes it. Not after `latest` s of a free kick's four seconds (it is struck at once).
 */
export const RUN_UP = {
  back: 1.3,
  backTime: 0.45,
  backSpeed: 0.6,
  inSpeed: 0.9,
  reach: 0.2,
  maxTime: 1.6,
  latest: 3.0,
}

/** Flying substitutions (7.5). */
export const SUBSTITUTION = {
  /** The player going off jogs to this far outside the touch line in his zone... */
  exitDepth: 0.6,
  /** ...and within this distance of it the substitute takes his place. */
  arrive: 0.7,
  /**
   * A restart is not taken while the team's own substitutions are under way, for at most this long
   * from the start of the restart (the four seconds count only once the taker is at the ball).
   */
  restartWait: 8,
  /** Suggested substitutions (a meter red, `TIRED`) when the substitute plays at least this much fresher. */
  suggestGain: 0.15,
  /** Free kick to a tired team (a meter red, or the line's shift yellow): the taker holds back this long (s). */
  tiredWait: 2.5,
}

export const BREAK = {
  /** First everybody stops where he is for the siren (seconds)... */
  stand: 1.9, // (the siren lasts 1.6 s)
  /** ...then jogs off; the screen opens this long after the siren. */
  walkOff: 6.3,
  jogSpeed: 6,
  accel: 8,
  /** Pulling up for the siren (m/s²). */
  stop: 16,
  exitX: -(COURT.halfWidth + 1.4),
} as const

export const SWITCHING = {
  /**
   * Nearest and assisted, a loose ball nobody of either side has (the user, 2026-12-16, X1 branch):
   * control goes to the man of ours who gets to it first, once he is `looseMargin` s quicker than the
   * one controlled: an outfield man (the keeper is the computer's on a loose ball, the user
   * 2026-12-16; earlier a ball rolling to him gave him).
   */
  looseMargin: 0.15,
  /** The controlled man within `looseNear` m of it keeps control unless another is this much (s) quicker. */
  looseNear: 2.5,
  looseNearMargin: 0.35,
  /** Nearest-player mode: another player must be this much closer to the ball before control moves. */
  // (Was 1.0 m, 0.4 s and 1.5 s, sharing the button's cooldown: control came late or not at all.)
  nearestHysteresis: 0.6,
  /** Minimum time between automatic switches (prevents flicker; the switch button is not blocked). */
  autoCooldown: 0.25,
  /** Automatic switching pauses this long after a manual switch. */
  manualHold: 1.0,
  /** Judged at where the ball will be this far (s) ahead (the carrier's or the ball's velocity). */
  lead: 0.5,
  /** A defender behind the ball (beaten, goal-side of him nobody) counts as this much (m) further away. */
  beatenPenalty: 2.5,
  /** Assisted mode: a goal-side defender this much better placed (m) takes over from a beaten one. */
  assistedMargin: 1.5,
  /**
   * Nearest and assisted: a man of ours this near (m) a loose ball an opponent is also this near, or
   * their carrier's ball, is fighting for it and is the one controlled (a ball slower than
   * `contestBallSpeed` m/s; the user, 2026-12-09).
   */
  contestReach: 1.2,
  contestBallSpeed: 5,
  /**
   * Their carrier running at our goal (within `within` m of it, at least `speed` m/s towards it): a man
   * less than `goalSide` m goal-side of the ball is beaten (scored `beatenScore` + his distance); the
   * others by their distance off the carrier's way to goal plus `depthWeight` per metre ahead of him
   * (the user, 2026-12-12: control came too late for the man who could still stop him).
   */
  runAtGoal: { within: 22, speed: 1.5, goalSide: 0.5, depthWeight: 0.15, beatenScore: 50 },
} as const

/**
 * How far (m) a defender reaches the ball with a stab: `POKE.reach`, round a human carrier with his
 * back turned in his attacking half `HUMAN_PRESS.backReach` (the ball is in front of him, past his body).
 */
export function pokeReach(
  s: {
    controlledId: number | null
    teams: readonly { attackDir: number }[]
    drill?: unknown
  },
  owner: { id: number; team: number; facing: number; pos: { y: number } },
): number {
  if (s.drill || owner.id !== s.controlledId) return POKE.reach
  const dir = s.teams[owner.team]!.attackDir
  const backTurned = Math.sin(owner.facing) * dir < -0.45 && owner.pos.y * dir > 0
  return backTurned ? HUMAN_PRESS.backReach : POKE.reach
}

/** The human carrier surfing: on the sole, or sprinting across with the ball (`HUMAN_PRESS`). */
/**
 * The human's turns with the ball holding the sprint button (the user, 2026-12-12: "surfing" side to
 * side at a sprint was too easy; straight on the ball stays his, and he can still turn). Turning faster
 * than `rate` rad/s adds the excess turn (a half turn = 1) to a load that ebbs away with `decay` s,
 * facing either way (up the court or back to the goal). At `full` load the close dribble holds the
 * ball `ahead` m further out (0: further out, a cut up the court ran past the press more often) with a
 * `grip` weaker pull, so it lags off his feet in a turn; past
 * `loseFrom` each sharp turn may let it get away (`losePerSec` per unit of load, at most `loseMax`
 * per s, while turning). The sprint touch's turn gather goes `touchAhead` m further out at full load,
 * off line by `angle` rad (sd). Ball control scales it all 1.15 (worst)..0.85. Without the sprint
 * nothing changes.
 */
/**
 * The human's close dribble (the user, 2026-12-13: the ball stuck to his foot, he surfed the whole
 * court alone): its pull is x `grip` and it is held `offset` m further out than a computer carrier's.
 */
export const HUMAN_DRIBBLE = {
  grip: 0.85,
  offset: 0.04,
  /** With the sprint held (the user, 2026-12-13: the ball further off him, easier to win, harder to
   * control; turning to and fro at a sprint takes skill): the close dribble's pull x `sprintGrip`,
   * `sprintOffset` m further out, the sprint touch knocked `sprintKnock` x as far as a computer
   * carrier's (was 0.6) and the turn touch gathered `sprintGather` m further out; an opponent in
   * contact wins it x `sprintSteal`. (`sprintGrip` 0.7 let the ball get behind him in a turn.) */
  sprintGrip: 1,
  sprintOffset: 0.2,
  sprintKnock: 1.3,
  sprintGather: 0.15,
  sprintSteal: 2.5,
  sprintStealAfter: 0.5,
} as const

/**
 * The human carrying the ball long (the user, 2026-12-13: a long dribble ends in losing it; chances
 * are built with passes): after `from` s on the ball an opponent in contact wins it `per` x more per
 * second more, at most x (1 + `max`).
 */
export const HUMAN_CARRY = { from: 3, per: 0.35, max: 2 } as const

export const SPRINT_TURN = {
  /** (The user, later the same day: not so tight without the sprint either, and a press should win a
   * spinning or surfing ball much sooner.) Without the sprint a turn counts this much... */
  walk: 0.8,
  /** ...and with an opponent within `pressFrom` m the looseness and the chance to lose it grow, up to
   * x (1 + `press`) with him at `pressAt` m. */
  pressFrom: 1.8,
  pressAt: 0.8,
  press: 1,
  /** An opponent in contact wins it at up to x (1 + `steal`) the rate at full looseness. */
  steal: 2,
  /** (2026-12-13, the user: straight on, one turn either way or one about-turn keep the ball; turning
   * to and fro loses it.) The first `free` of the load (about one about-turn) does nothing. */
  free: 1.1,
  /** With the sprint held, a turn of `breakAngle` rad or more from where he was heading (his facing
   * `breakLag` s ago, roughly) loses the ball: it runs on that way at least `breakSpeed` m/s, and he
   * cannot touch it for `breakGap` s (the user, 2026-12-13: at a sprint a turn of 90° or more always
   * loses it; he may get it back). */
  breakAngle: Math.PI * 0.45,
  breakLag: 0.8,
  /** ...only at this pace or more (m/s): from a jog he may turn and go. */
  breakFrom: 4,
  breakSpeed: 3,
  breakGap: 0.25,
  /** Turning with an opponent within `pressFrom` m: he wins it x (1 + `turnSteal`) (a turn to the side
   * is where the defender gets a foot in). */
  turnSteal: 0.6,
  rate: 1.5,
  decay: 2.5,
  full: 2.6,
  ahead: 0,
  grip: 0.35,
  loseFrom: 1.5,
  losePerSec: 2,
  loseMax: 2.5,
  touchAhead: 0.5,
  angle: 0.2,
} as const

export function humanSurfing(
  s: {
    controlledId: number | null
    drill?: unknown
    humanCarry: {
      id: number | null
      sole: number
      sprint: number
      turns: number
      facing: number
      turning: boolean
      ref: number
      sprinting: boolean
      sprintFor: number
    }
  },
  owner: { id: number },
): 'sole' | 'sprint' | null {
  if (s.drill || owner.id !== s.controlledId || s.humanCarry.id !== owner.id) return null
  if (s.humanCarry.sole > HUMAN_PRESS.surfAfter) return 'sole'
  return s.humanCarry.sprint > HUMAN_PRESS.sprintAfter ? 'sprint' : null
}

/**
 * Experimental-branch switches (X1 doc §7): only what is cheap to switch off. The ball model itself is
 * not flagged (the stable worktree is the comparison).
 */
export const EXPERIMENT = {
  vibration: true,
  aftertouch: true,
  shotTypes: true,
  directedRuns: true,
} as const

/** A called run the right stick points (X1.8): this long (m), ending this far inside the lines (m). */
export const DIRECTED_RUN = { length: 9, margin: 1.2 } as const

/**
 * The human's special shots (X1.8). Chip: a lob at `chipSpeed` m/s (by charge) dropping to `chipHeight`
 * m at the goal line. Finesse: aimed `finesseOut` m outside the post and curled back in, at
 * `finesseSpeed` of the driven pace, a little truer (`finesseError`).
 */
export const SHOT_KINDS = {
  chipSpeed: [7, 12] as const,
  chipHeight: 1.5,
  chipError: 0.9,
  finesseOut: 0.9,
  /** (Measured against the plain estimate, decay and drag included.) */
  finesseCurl: 0.9,
  finesseSpeed: 0.82,
  finesseError: 0.75,
  finesseHeight: 0.5,
} as const

/**
 * Aftertouch on the human's own shot (X1.8): for `window` s the stick across its flight (beyond
 * `deadZone`) adds side spin at `curlRate` rad/s² up to `curlMax`; pulled back against it (beyond
 * `dipFrom`) a lifted shot is brought down at `dipRate` m/s² up to `dipMax` m/s downward.
 */
export const AFTERTOUCH = {
  window: 0.3,
  deadZone: 0.45,
  curlRate: 40,
  curlMax: 9,
  dipFrom: 0.5,
  dipRate: 12,
  dipMax: 4,
} as const
