/**
 * Versioned futsal rules (data only). One object per edition of the FIFA Futsal Laws of the Game, and
 * the game's own rules: the edition with the game's deliberate deviations, each listed in
 * `GAME_DEVIATIONS`. The simulation reads its rule constants from `GAME_RULES` (via
 * `SimulationConfig`); rules not implemented yet (fouls, cards, timeouts, substitutions) are recorded
 * here for Milestone 7. No behaviour lives here.
 */

/** Where a restart may be scored from directly (into the opponents' goal). */
export interface DirectGoal {
  kickOff: boolean
  kickIn: boolean
  corner: boolean
  goalClearance: boolean
  directFreeKick: boolean
  indirectFreeKick: boolean
  /** The keeper throwing (or releasing from the hands) in open play. */
  keeperThrow: boolean
}

export interface RulesEdition {
  id: string
  name: string
  /** ISO date the edition takes effect. */
  effectiveFrom: string
  source: string
  /** Law 1. Lengths in metres. */
  court: {
    /** International matches: [min, max]. */
    lengthRange: readonly [number, number]
    widthRange: readonly [number, number]
    goalWidth: number
    goalHeight: number
    /** Posts and bar, and every line. */
    lineWidth: number
    centreCircleRadius: number
    /** Quarter circles of this radius from the outside of each post, joined by a straight line. */
    penaltyAreaRadius: number
    penaltyMark: number
    /** The 10 m mark (DFKSAF). */
    secondPenaltyMark: number
    cornerArcRadius: number
    /** Corner distance mark outside the court, this far from the corner arc. */
    cornerDistanceMark: number
    /** Substitution zone: starts this far from the halfway line, this long, in the team's own half. */
    substitutionZone: { fromHalfway: number; length: number }
  }
  /** Law 3. */
  players: { onCourt: number; minOnCourt: number; maxSubstitutes: number }
  /** Law 7. */
  time: {
    periods: number
    periodMinutes: number
    /** Playing time: the clock stops whenever the ball is out of play. */
    effectiveTime: boolean
    halftimeMaxMinutes: number
    timeoutsPerPeriod: number
    timeoutSeconds: number
    timeoutsInExtraTime: number
  }
  /** Laws 8, 13, 15, 16, 17. */
  restarts: {
    /** Opponents' distance at kick-ins, corners and free kicks. */
    opponentDistance: number
    /** Kick-ins, corners, free kicks and goal clearances must be taken within this time once ready. */
    timeLimit: number
    /** Kick-offs have no time limit. */
    kickOffTimeLimit: number | null
    /** False: a goal clearance is in play once thrown and clearly moving, inside the area too. */
    goalClearanceMustLeaveArea: boolean
    directGoal: DirectGoal
  }
  /** Laws 12 and 16. */
  goalkeeper: {
    /** Control with hands or feet in the own half, then an indirect free kick. */
    ownHalfControlLimit: number
    /** No second touch in the own half after a team-mate's deliberate pass until an opponent plays it. */
    secondPossessionBan: boolean
    /** Hands for a ball deliberately kicked to him by a team-mate (kick-ins included). */
    handsFromTeamMateKick: boolean
  }
  /** Law 12. */
  fouls: {
    /** Direct-free-kick fouls a team may commit in a period before every further one is a DFKSAF. */
    accumulatedBeforeDfksaf: number
    /** Inside this distance from the end line the DFKSAF is taken from the 10 m mark or the foul spot. */
    dfksafChoiceDepth: number
    dfksafWall: boolean
    /** Fouls from the second period go on counting in extra time. */
    extraTimeKeepsSecondPeriod: boolean
  }
  /** Laws 3 and 12. */
  discipline: {
    cautionsForSendingOff: number
    /** A sent-off player may be replaced after this much playing time (or a goal, see Law 3). */
    sendOffReductionSeconds: number
  }
}

/** FIFA Futsal Laws of the Game 2025-26: the edition in force in 2026. */
export const FIFA_FUTSAL_2025_26: RulesEdition = {
  id: 'fifa-futsal-2025-26',
  name: 'FIFA Futsal Laws of the Game 2025-26',
  effectiveFrom: '2025-09-05',
  source: 'FIFA, Futsal Laws of the Game 2025-26 (English text authoritative)',
  court: {
    lengthRange: [38, 42],
    widthRange: [20, 25],
    goalWidth: 3,
    goalHeight: 2,
    lineWidth: 0.08,
    centreCircleRadius: 3,
    penaltyAreaRadius: 6,
    penaltyMark: 6,
    secondPenaltyMark: 10,
    cornerArcRadius: 0.25,
    cornerDistanceMark: 5,
    substitutionZone: { fromHalfway: 5, length: 5 },
  },
  players: { onCourt: 5, minOnCourt: 3, maxSubstitutes: 9 },
  time: {
    periods: 2,
    periodMinutes: 20,
    effectiveTime: true,
    halftimeMaxMinutes: 15,
    timeoutsPerPeriod: 1,
    timeoutSeconds: 60,
    timeoutsInExtraTime: 0,
  },
  restarts: {
    opponentDistance: 5,
    timeLimit: 4,
    kickOffTimeLimit: null,
    goalClearanceMustLeaveArea: false,
    directGoal: {
      kickOff: true,
      kickIn: false,
      corner: true,
      goalClearance: false,
      directFreeKick: true,
      indirectFreeKick: false,
      keeperThrow: false,
    },
  },
  goalkeeper: { ownHalfControlLimit: 4, secondPossessionBan: true, handsFromTeamMateKick: false },
  fouls: {
    accumulatedBeforeDfksaf: 5,
    dfksafChoiceDepth: 10,
    dfksafWall: false,
    extraTimeKeepsSecondPeriod: true,
  },
  discipline: { cautionsForSendingOff: 2, sendOffReductionSeconds: 120 },
}

/** Every edition the game knows, newest first. */
export const RULES_EDITIONS: readonly RulesEdition[] = [FIFA_FUTSAL_2025_26]

/** The edition the game follows. */
export const OFFICIAL_RULES = FIFA_FUTSAL_2025_26

/** A deliberate difference between the game and the official edition: the path and why. */
export interface RulesDeviation {
  path: string
  why: string
}

export const GAME_DEVIATIONS: readonly RulesDeviation[] = [
  {
    path: 'restarts.opponentDistance',
    why: '4 m instead of 5 m at kick-ins, corners and free kicks: a game setting (RULES_DESIGN.md)',
  },
  {
    path: 'restarts.goalClearanceMustLeaveArea',
    why: 'the ball must leave the penalty area before anybody touches it (older Laws), else retaken',
  },
]

/** The rules the game plays: the official edition with the deviations above. */
export const GAME_RULES: RulesEdition = {
  ...OFFICIAL_RULES,
  id: `${OFFICIAL_RULES.id}+game`,
  restarts: { ...OFFICIAL_RULES.restarts, opponentDistance: 4, goalClearanceMustLeaveArea: true },
}
